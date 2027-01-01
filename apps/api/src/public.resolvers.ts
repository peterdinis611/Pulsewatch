import * as argon2 from "argon2";
import { Inject } from "@nestjs/common";
import { Args, Context, Mutation, Query, Resolver, Subscription } from "@nestjs/graphql";
import { PrismaService } from "./prisma.service";
import { PubSub } from "./pubsub";
import { dateTimeScalar, jsonScalar } from "./scalars";
import { MonitorsService, type CreateMonitorInput, type UpdateMonitorInput } from "./monitors.service";
import { SchedulerService } from "./scheduler.service";
import { loadPublicStatus } from "./public-status";
import { loadSlaReport } from "./sla";
import { daysUntil } from "./ssl";
import { SERVICE_TOKEN_HEADER } from "@pulsewatch/shared";
import { randomUUID } from "node:crypto";
import {
  clearSessionCookie,
  graphqlError,
  publicUser,
  requireAdmin,
  readCookie,
  requireCsrf,
  requireUser,
  setSessionCookie,
  type GqlContext,
} from "./auth";
import { hashToken, randomToken } from "./crypto";
import { consumeRateLimit } from "./rate-limit";
import { actorFromMetadata, auditSummary, writeAudit } from "./audit";
import { clientAgent, clientIp, normalizeDisplayName, normalizeEmail, registrationOpen } from "./security";
import { parseHm } from "./ops-policy";

@Resolver("Monitor")
export class PublicResolvers {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PubSub) private readonly pubsub: PubSub,
    @Inject(MonitorsService) private readonly monitorsService: MonitorsService,
    @Inject(SchedulerService) private readonly scheduler: SchedulerService,
  ) {}

  @Query("me")
  me(@Context() ctx: GqlContext) {
    return ctx.user ? publicUser(ctx.user) : null;
  }

  @Query("registrationOpen")
  async registrationOpen() {
    const count = await this.prisma.client.user.count();
    return registrationOpen(count);
  }

  @Query("mySessions")
  async mySessions(@Context() ctx: GqlContext) {
    const user = requireUser(ctx);
    await this.prisma.client.session.deleteMany({
      where: { userId: user.id, expiresAt: { lte: new Date() } },
    });
    const sessions = await this.prisma.client.session.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      lastSeenAt: session.lastSeenAt,
      userAgent: session.userAgent,
      ip: session.ip,
      current: session.id === ctx.sessionId,
    }));
  }

  @Query("myActivity")
  async myActivity(@Context() ctx: GqlContext, @Args("limit") limit?: number) {
    const user = requireUser(ctx);
    const take = Math.min(20, Math.max(1, limit ?? 8));
    const items = await this.prisma.client.auditLog.findMany({
      where: { actorUserId: user.id },
      orderBy: { createdAt: "desc" },
      take,
    });
    return items.map((item) => {
      const actor = actorFromMetadata(item.metadataJson);
      return {
        id: item.id,
        action: item.action,
        entity: item.entity,
        entityId: item.entityId,
        actorEmail: actor.email,
        actorRole: actor.role,
        summary: auditSummary(item.action, item.metadataJson),
        metadataJson: item.metadataJson,
        createdAt: item.createdAt,
      };
    });
  }

  @Query("workspace")
  async workspace(@Context() ctx: GqlContext) {
    requireUser(ctx);
    return this.ensureWorkspace();
  }

  @Query("overview")
  async overview(@Context() ctx: GqlContext) {
    requireUser(ctx);
    const staleMs = Number(process.env["WORKER_STALE_MS"] ?? 180_000);
    const [monitorsTotal, up, down, paused, unknown, openIncidents, pendingEmails, failedEmails, sentEmails, workers] =
      await Promise.all([
        this.prisma.client.monitor.count({ where: { deletedAt: null } }),
        this.prisma.client.monitor.count({ where: { deletedAt: null, status: "UP" } }),
        this.prisma.client.monitor.count({ where: { deletedAt: null, status: "DOWN" } }),
        this.prisma.client.monitor.count({ where: { deletedAt: null, status: "PAUSED" } }),
        this.prisma.client.monitor.count({ where: { deletedAt: null, status: "UNKNOWN" } }),
        this.prisma.client.incident.count({ where: { status: "OPEN" } }),
        this.prisma.client.notificationOutbox.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } }),
        this.prisma.client.notificationOutbox.count({ where: { status: { in: ["FAILED", "DEAD"] } } }),
        this.prisma.client.notificationOutbox.count({ where: { status: "SENT" } }),
        this.prisma.client.worker.findMany({ select: { lastHeartbeatAt: true } }),
      ]);
    const now = Date.now();
    return {
      monitorsTotal,
      up,
      down,
      paused,
      unknown,
      openIncidents,
      pendingEmails,
      failedEmails,
      sentEmails,
      liveWorkers: workers.filter((worker) => now - worker.lastHeartbeatAt.getTime() <= staleMs).length,
    };
  }

  @Query("monitors")
  async monitors(
    @Context() ctx: GqlContext,
    @Args("filter") filter?: { status?: string; type?: string; search?: string; groupName?: string; tag?: string },
  ) {
    requireUser(ctx);
    return this.prisma.client.monitor.findMany({
      where: monitorWhere(filter),
      include: { headers: true, recipients: true, tags: true },
      orderBy: { name: "asc" },
    });
  }

  @Query("monitorsPage")
  async monitorsPage(
    @Context() ctx: GqlContext,
    @Args("filter") filter?: { status?: string; type?: string; search?: string; groupName?: string; tag?: string },
    @Args("page") page?: number,
    @Args("pageSize") pageSize?: number,
  ) {
    requireUser(ctx);
    const paging = pageArgs(page, pageSize);
    const where = monitorWhere(filter);
    const [total, items] = await Promise.all([
      this.prisma.client.monitor.count({ where }),
      this.prisma.client.monitor.findMany({
        where,
        include: { headers: true, recipients: true, tags: true },
        orderBy: { name: "asc" },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);
    return { items, page: pageInfo(total, paging.page, paging.pageSize) };
  }

  @Query("incidents")
  async incidents(
    @Context() ctx: GqlContext,
    @Args("filter") filter?: { status?: string; monitorId?: string; search?: string },
    @Args("page") page?: number,
    @Args("pageSize") pageSize?: number,
  ) {
    requireUser(ctx);
    const paging = pageArgs(page, pageSize, 10);
    const where = {
      ...(filter?.status ? { status: filter.status as never } : {}),
      ...(filter?.monitorId ? { monitorId: filter.monitorId } : {}),
      ...(filter?.search
        ? {
            OR: [{ cause: { contains: filter.search } }, { monitor: { name: { contains: filter.search } } }],
          }
        : {}),
      monitor: { deletedAt: null },
    };
    const [total, rows] = await Promise.all([
      this.prisma.client.incident.count({ where }),
      this.prisma.client.incident.findMany({
        where,
        include: { monitor: { select: { name: true } } },
        orderBy: { startedAt: "desc" },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);
    return {
      items: rows.map((row) => ({ ...row, monitorName: row.monitor.name })),
      page: pageInfo(total, paging.page, paging.pageSize),
    };
  }

  @Query("incident")
  async incident(@Context() ctx: GqlContext, @Args("id") id: string) {
    requireUser(ctx);
    const row = await this.prisma.client.incident.findFirst({
      where: { id, monitor: { deletedAt: null } },
      include: { monitor: { select: { name: true } }, notes: { orderBy: { createdAt: "asc" } } },
    });
    return row ? incidentView(row) : null;
  }

  @Query("monitorGroups")
  async monitorGroups(@Context() ctx: GqlContext) {
    requireUser(ctx);
    const rows = await this.prisma.client.monitor.findMany({
      where: { deletedAt: null, groupName: { not: null } },
      select: { groupName: true },
      distinct: ["groupName"],
      orderBy: { groupName: "asc" },
    });
    return rows.map((row) => row.groupName).filter((name): name is string => Boolean(name));
  }

  @Query("monitorTags")
  async monitorTags(@Context() ctx: GqlContext) {
    requireUser(ctx);
    const rows = await this.prisma.client.monitorTag.findMany({
      where: { monitor: { deletedAt: null } },
      select: { name: true },
      distinct: ["name"],
      orderBy: { name: "asc" },
    });
    return rows.map((row) => row.name);
  }

  @Query("sslCertificates")
  async sslCertificates(@Context() ctx: GqlContext) {
    requireUser(ctx);
    const monitors = await this.prisma.client.monitor.findMany({
      where: { deletedAt: null, type: "SSL" },
      select: { id: true, name: true, target: true, status: true },
    });
    if (monitors.length === 0) {
      return [];
    }
    const observations = await this.prisma.client.sslObservation.findMany({
      where: { monitorId: { in: monitors.map((monitor) => monitor.id) } },
      orderBy: { observedAt: "desc" },
    });
    const latest = new Map<string, (typeof observations)[number]>();
    for (const observation of observations) {
      if (!latest.has(observation.monitorId)) {
        latest.set(observation.monitorId, observation);
      }
    }
    const now = new Date();
    return monitors
      .flatMap((monitor) => {
        const observation = latest.get(monitor.id);
        if (!observation) {
          return [];
        }
        return [
          {
            monitorId: monitor.id,
            monitorName: monitor.name,
            target: monitor.target,
            status: monitor.status,
            fingerprint: observation.fingerprint,
            notAfter: observation.notAfter,
            daysRemaining: daysUntil(observation.notAfter, now),
            observedAt: observation.observedAt,
          },
        ];
      })
      .sort((left, right) => left.daysRemaining - right.daysRemaining || left.monitorName.localeCompare(right.monitorName, "sk"));
  }

  @Query("slaReport")
  async slaReport(@Context() ctx: GqlContext, @Args("days") days?: number) {
    requireUser(ctx);
    return loadSlaReport(this.prisma, days);
  }

  @Query("notifications")
  async notifications(
    @Context() ctx: GqlContext,
    @Args("filter") filter?: { status?: string; type?: string; search?: string; monitorId?: string },
    @Args("page") page?: number,
    @Args("pageSize") pageSize?: number,
  ) {
    requireUser(ctx);
    const paging = pageArgs(page, pageSize, 10);
    const where = {
      ...(filter?.status ? { status: filter.status as never } : {}),
      ...(filter?.type ? { type: filter.type as never } : {}),
      ...(filter?.monitorId ? { monitorId: filter.monitorId } : {}),
      ...(filter?.search
        ? {
            OR: [
              { monitor: { name: { contains: filter.search } } },
              { deliveries: { some: { recipient: { contains: filter.search } } } },
              { idempotencyKey: { contains: filter.search } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.client.notificationOutbox.count({ where }),
      this.prisma.client.notificationOutbox.findMany({
        where,
        include: { deliveries: true, monitor: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);
    return {
      items: items.map((item) => ({ ...item, monitorName: item.monitor?.name ?? null })),
      page: pageInfo(total, paging.page, paging.pageSize),
    };
  }

  @Query("notification")
  async notification(@Context() ctx: GqlContext, @Args("id") id: string) {
    requireUser(ctx);
    const item = await this.prisma.client.notificationOutbox.findUnique({
      where: { id },
      include: { deliveries: true, monitor: { select: { name: true } } },
    });
    return item ? { ...item, monitorName: item.monitor?.name ?? null } : null;
  }

  @Query("monitor")
  async monitor(@Context() ctx: GqlContext, @Args("id") id: string) {
    requireUser(ctx);
    return this.prisma.client.monitor.findFirst({
      where: { id, deletedAt: null },
      include: { headers: true, recipients: true, tags: true },
    });
  }

  @Query("workers")
  async workers(@Context() ctx: GqlContext) {
    requireUser(ctx);
    const staleMs = Number(process.env["WORKER_STALE_MS"] ?? 180_000);
    const workers = await this.prisma.client.worker.findMany({
      orderBy: { lastHeartbeatAt: "desc" },
    });
    const now = Date.now();
    return workers.map((worker) => ({
      ...worker,
      alive: now - worker.lastHeartbeatAt.getTime() <= staleMs,
    }));
  }

  @Query("worker")
  async worker(@Context() ctx: GqlContext, @Args("id") id: string) {
    requireUser(ctx);
    const found = await this.prisma.client.worker.findFirst({
      where: { OR: [{ id }, { instanceId: id }] },
    });
    if (!found) {
      return null;
    }
    const staleMs = Number(process.env["WORKER_STALE_MS"] ?? 180_000);
    return {
      ...found,
      alive: Date.now() - found.lastHeartbeatAt.getTime() <= staleMs,
    };
  }

  @Mutation("login")
  async login(
    @Context() ctx: GqlContext,
    @Args("email") email: string,
    @Args("password") password: string,
  ) {
    const ip = clientIp(ctx.req);
    if (!consumeRateLimit(`login:${ip}`, 10, 15 * 60 * 1000)) {
      throw graphqlError("UNAVAILABLE", "Too many login attempts");
    }
    if (password.length > 128) {
      throw graphqlError("UNAUTHENTICATED", "Invalid email or password");
    }
    const normalized = normalizeEmail(email);
    const user = normalized
      ? await this.prisma.client.user.findUnique({
          where: { email: normalized },
        })
      : null;
    const passwordOk = user
      ? await argon2.verify(user.passwordHash, password)
      : await dummyPasswordCheck(password);
    if (!user || !passwordOk) {
      throw graphqlError("UNAUTHENTICATED", "Invalid email or password");
    }
    const token = randomToken();
    const csrfSecret = randomToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.client.session.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    await this.prisma.client.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        csrfSecret,
        expiresAt,
        lastSeenAt: new Date(),
        userAgent: clientAgent(ctx.req),
        ip,
      },
    });
    const updated = await this.prisma.client.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    setSessionCookie(ctx.res, token, csrfSecret, expiresAt);
    await writeAudit(this.prisma, updated, "auth.login", "user", updated.id, { email: updated.email });
    return { user: publicUser(updated), csrfToken: csrfSecret };
  }

  @Mutation("register")
  async register(
    @Context() ctx: GqlContext,
    @Args("email") email: string,
    @Args("password") password: string,
  ) {
    const ip = clientIp(ctx.req);
    if (!consumeRateLimit(`register:${ip}`, 8, 15 * 60 * 1000)) {
      throw graphqlError("UNAVAILABLE", "Too many registration attempts");
    }
    const userCount = await this.prisma.client.user.count();
    if (!registrationOpen(userCount)) {
      throw graphqlError("FORBIDDEN", "Registrácia je zatvorená. Účet ti pridá admin v tíme.");
    }
    const normalized = normalizeEmail(email);
    if (!normalized) {
      throw graphqlError("BAD_USER_INPUT", "Zadaj platný e-mail.");
    }
    assertPassword(password);
    const existing = await this.prisma.client.user.findUnique({ where: { email: normalized } });
    if (existing) {
      throw graphqlError("BAD_USER_INPUT", "Tento e-mail už má účet.");
    }
    const user = await this.prisma.client.user.create({
      data: {
        email: normalized,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        role: "ADMIN",
        lastLoginAt: new Date(),
      },
    });
    const token = randomToken();
    const csrfSecret = randomToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.client.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        csrfSecret,
        expiresAt,
        lastSeenAt: new Date(),
        userAgent: clientAgent(ctx.req),
        ip,
      },
    });
    setSessionCookie(ctx.res, token, csrfSecret, expiresAt);
    await writeAudit(this.prisma, user, "auth.register", "user", user.id, { email: user.email, role: user.role });
    return { user: publicUser(user), csrfToken: csrfSecret };
  }

  @Mutation("completeOnboarding")
  async completeOnboarding(@Context() ctx: GqlContext, @Args("companyName") companyName: string) {
    const user = requireUser(ctx);
    requireCsrf(ctx);
    const name = normalizeDisplayName(companyName);
    if (name.length < 2 || name.length > 80) {
      throw graphqlError("BAD_USER_INPUT", "Názov firmy musí mať 2 až 80 znakov.");
    }
    if (user.role === "ADMIN") {
      await this.prisma.client.workspace.upsert({
        where: { id: "default" },
        update: { companyName: name },
        create: { id: "default", companyName: name },
      });
    } else {
      const workspace = await this.ensureWorkspace();
      if (!workspace.companyName) {
        throw graphqlError("FORBIDDEN", "Admin musí najprv nastaviť názov firmy.");
      }
    }
    const monitorCount = await this.prisma.client.monitor.count({ where: { deletedAt: null } });
    if (monitorCount === 0) {
      throw graphqlError("BAD_USER_INPUT", "Pridaj aspoň jeden monitor.");
    }
    const updated = await this.prisma.client.user.update({
      where: { id: user.id },
      data: { onboardingCompletedAt: new Date() },
    });
    await writeAudit(this.prisma, user, "auth.onboarding", "workspace", "default", { companyName: name });
    return publicUser(updated);
  }

  @Mutation("changePassword")
  async changePassword(
    @Context() ctx: GqlContext,
    @Args("currentPassword") currentPassword: string,
    @Args("newPassword") newPassword: string,
  ) {
    const user = requireUser(ctx);
    requireCsrf(ctx);
    if (!consumeRateLimit(`password:${user.id}`, 8, 15 * 60 * 1000)) {
      throw graphqlError("UNAVAILABLE", "Príliš veľa pokusov o zmenu hesla.");
    }
    if (!(await argon2.verify(user.passwordHash, currentPassword))) {
      throw graphqlError("UNAUTHENTICATED", "Súčasné heslo nesedí.");
    }
    assertPassword(newPassword);
    if (currentPassword === newPassword) {
      throw graphqlError("BAD_USER_INPUT", "Nové heslo musí byť iné ako súčasné.");
    }
    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { passwordHash: await argon2.hash(newPassword, { type: argon2.argon2id }) },
    });
    const token = ctx.req ? readCookie(ctx.req, "pw_session") : undefined;
    if (token) {
      await this.prisma.client.session.deleteMany({
        where: { userId: user.id, tokenHash: { not: hashToken(token) } },
      });
    }
    await writeAudit(this.prisma, user, "auth.password", "user", user.id, { email: user.email });
    return true;
  }

  @Mutation("updateProfile")
  async updateProfile(@Context() ctx: GqlContext, @Args("displayName") displayName: string) {
    const user = requireUser(ctx);
    requireCsrf(ctx);
    const name = normalizeDisplayName(displayName);
    if (name.length < 2 || name.length > 80) {
      throw graphqlError("BAD_USER_INPUT", "Meno musí mať 2 až 80 znakov.");
    }
    const updated = await this.prisma.client.user.update({
      where: { id: user.id },
      data: { displayName: name },
    });
    await writeAudit(this.prisma, updated, "profile.update", "user", updated.id, { name });
    return publicUser(updated);
  }

  @Mutation("revokeSession")
  async revokeSession(@Context() ctx: GqlContext, @Args("id") id: string) {
    const user = requireUser(ctx);
    requireCsrf(ctx);
    const session = await this.prisma.client.session.findFirst({
      where: { id, userId: user.id },
    });
    if (!session) {
      throw graphqlError("NOT_FOUND", "Relácia sa nenašla.");
    }
    await this.prisma.client.session.delete({ where: { id: session.id } });
    if (session.id === ctx.sessionId) {
      clearSessionCookie(ctx.res);
    }
    await writeAudit(this.prisma, user, "session.revoke", "session", session.id, { current: session.id === ctx.sessionId });
    return true;
  }

  @Mutation("revokeOtherSessions")
  async revokeOtherSessions(@Context() ctx: GqlContext) {
    const user = requireUser(ctx);
    requireCsrf(ctx);
    await this.prisma.client.session.deleteMany({
      where: {
        userId: user.id,
        ...(ctx.sessionId ? { id: { not: ctx.sessionId } } : {}),
      },
    });
    await writeAudit(this.prisma, user, "session.revoke_others", "user", user.id, {});
    return true;
  }

  @Mutation("updateWorkspace")
  async updateWorkspace(@Context() ctx: GqlContext, @Args("companyName") companyName: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const name = normalizeDisplayName(companyName);
    if (name.length < 2 || name.length > 80) {
      throw graphqlError("BAD_USER_INPUT", "Názov firmy musí mať 2 až 80 znakov.");
    }
    const workspace = await this.prisma.client.workspace.upsert({
      where: { id: "default" },
      update: { companyName: name },
      create: { id: "default", companyName: name },
    });
    await writeAudit(this.prisma, actor, "workspace.update", "workspace", "default", { companyName: name });
    return workspace;
  }

  @Mutation("updatePublicPage")
  async updatePublicPage(
    @Context() ctx: GqlContext,
    @Args("headline") headline?: string,
    @Args("message") message?: string,
  ) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const current = await this.ensureWorkspace();
    const nextHeadline = headline === undefined ? current.publicHeadline : normalizePublicText(headline, 80);
    const nextMessage = message === undefined ? current.publicMessage : normalizePublicText(message, 400);
    if (headline !== undefined && headline.trim().length > 80) {
      throw graphqlError("BAD_USER_INPUT", "Nadpis status stránky môže mať najviac 80 znakov.");
    }
    if (message !== undefined && message.trim().length > 400) {
      throw graphqlError("BAD_USER_INPUT", "Text status stránky môže mať najviac 400 znakov.");
    }
    const workspace = await this.prisma.client.workspace.update({
      where: { id: "default" },
      data: { publicHeadline: nextHeadline, publicMessage: nextMessage },
    });
    await writeAudit(this.prisma, actor, "workspace.public", "workspace", "default", {
      headline: workspace.publicHeadline,
    });
    return workspace;
  }

  @Mutation("updateAlertPolicy")
  async updateAlertPolicy(
    @Context() ctx: GqlContext,
    @Args("quietHoursEnabled") quietHoursEnabled?: boolean,
    @Args("quietHoursStart") quietHoursStart?: string,
    @Args("quietHoursEnd") quietHoursEnd?: string,
    @Args("publicStatusEnabled") publicStatusEnabled?: boolean,
  ) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const current = await this.ensureWorkspace();
    const start = quietHoursStart ?? current.quietHoursStart;
    const end = quietHoursEnd ?? current.quietHoursEnd;
    if (parseHm(start) == null || parseHm(end) == null) {
      throw graphqlError("BAD_USER_INPUT", "Tichý režim musí mať čas v tvare HH:MM.");
    }
    const workspace = await this.prisma.client.workspace.update({
      where: { id: "default" },
      data: {
        ...(quietHoursEnabled !== undefined ? { quietHoursEnabled } : {}),
        quietHoursStart: start,
        quietHoursEnd: end,
        ...(publicStatusEnabled !== undefined ? { publicStatusEnabled } : {}),
      },
    });
    await writeAudit(this.prisma, actor, "workspace.alerts", "workspace", "default", {
      quietHoursEnabled: workspace.quietHoursEnabled,
      publicStatusEnabled: workspace.publicStatusEnabled,
    });
    return workspace;
  }

  @Mutation("createMaintenanceWindow")
  async createMaintenanceWindow(
    @Context() ctx: GqlContext,
    @Args("title") title: string,
    @Args("startsAt") startsAt: Date,
    @Args("endsAt") endsAt: Date,
    @Args("monitorId") monitorId?: string | null,
  ) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const name = normalizeDisplayName(title);
    if (name.length < 2 || name.length > 80) {
      throw graphqlError("BAD_USER_INPUT", "Názov údržby musí mať 2 až 80 znakov.");
    }
    if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime()) || !(endsAt instanceof Date) || Number.isNaN(endsAt.getTime())) {
      throw graphqlError("BAD_USER_INPUT", "Údržba potrebuje platný začiatok a koniec.");
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw graphqlError("BAD_USER_INPUT", "Koniec údržby musí byť po začiatku.");
    }
    if (endsAt.getTime() - startsAt.getTime() > 14 * 24 * 60 * 60 * 1000) {
      throw graphqlError("BAD_USER_INPUT", "Údržba môže trvať najviac 14 dní.");
    }
    if (monitorId) {
      await this.monitorsService.requireMonitor(monitorId);
    }
    const row = await this.prisma.client.maintenanceWindow.create({
      data: {
        title: name,
        startsAt,
        endsAt,
        monitorId: monitorId || null,
      },
      include: { monitor: { select: { name: true } } },
    });
    await writeAudit(this.prisma, actor, "maintenance.create", "maintenance", row.id, { name: row.title });
    const now = Date.now();
    return {
      id: row.id,
      monitorId: row.monitorId,
      monitorName: row.monitor?.name ?? null,
      title: row.title,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      active: row.startsAt.getTime() <= now && row.endsAt.getTime() > now,
    };
  }

  @Mutation("deleteMaintenanceWindow")
  async deleteMaintenanceWindow(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const row = await this.prisma.client.maintenanceWindow.findUnique({ where: { id } });
    if (!row) {
      throw graphqlError("NOT_FOUND", "Údržbové okno sa nenašlo.");
    }
    await this.prisma.client.maintenanceWindow.delete({ where: { id } });
    await writeAudit(this.prisma, actor, "maintenance.delete", "maintenance", id, { name: row.title });
    return true;
  }

  @Mutation("logout")
  async logout(@Context() ctx: GqlContext) {
    if (ctx.user) {
      requireCsrf(ctx);
    }
    const token = ctx.req ? readCookie(ctx.req, "pw_session") : undefined;
    if (token) {
      await this.prisma.client.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    }
    clearSessionCookie(ctx.res);
    return true;
  }

  @Mutation("createMonitor")
  async createMonitor(@Context() ctx: GqlContext, @Args("input") input: CreateMonitorInput) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const monitor = await this.monitorsService.create(input);
    await writeAudit(this.prisma, actor, "monitor.create", "monitor", monitor.id, {
      name: monitor.name,
      type: monitor.type,
    });
    return monitor;
  }

  @Mutation("updateMonitor")
  async updateMonitor(
    @Context() ctx: GqlContext,
    @Args("id") id: string,
    @Args("input") input: UpdateMonitorInput,
  ) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const monitor = await this.monitorsService.update(id, input);
    await writeAudit(this.prisma, actor, "monitor.update", "monitor", monitor.id, { name: monitor.name });
    return monitor;
  }

  @Mutation("pauseMonitor")
  async pauseMonitor(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const monitor = await this.monitorsService.pause(id);
    await writeAudit(this.prisma, actor, "monitor.pause", "monitor", monitor.id, { name: monitor.name });
    return monitor;
  }

  @Mutation("resumeMonitor")
  async resumeMonitor(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const monitor = await this.monitorsService.resume(id);
    await writeAudit(this.prisma, actor, "monitor.resume", "monitor", monitor.id, { name: monitor.name });
    return monitor;
  }

  @Mutation("runMonitorCheck")
  async runMonitorCheck(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    if (!consumeRateLimit(`run-check:${id}`, 1, 10_000)) {
      throw graphqlError("UNAVAILABLE", "Kontrolu môžeš spustiť znova o chvíľu.");
    }
    const monitor = await this.monitorsService.requireMonitor(id);
    if (monitor.pausedAt || monitor.status === "PAUSED") {
      throw graphqlError("BAD_USER_INPUT", "Pozastavený monitor sa nespúšťa. Najprv ho obnov.");
    }
    if (monitor.type === "HEARTBEAT") {
      throw graphqlError("BAD_USER_INPUT", "Heartbeat monitor sa ozýva sám. Pošli signál na jeho URL.");
    }
    const open = await this.prisma.client.checkJob.findFirst({
      where: { monitorId: id, status: { in: ["PENDING", "LEASED"] } },
    });
    if (!open) {
      const last = await this.prisma.client.checkJob.findFirst({
        where: { monitorId: id },
        orderBy: { sequence: "desc" },
      });
      await this.prisma.client.checkJob.create({
        data: {
          checkId: randomUUID(),
          monitorId: id,
          sequence: (last?.sequence ?? monitor.appliedSequence) + 1,
          status: "PENDING",
          scheduledAt: new Date(),
        },
      });
    }
    await this.prisma.client.monitor.update({
      where: { id },
      data: { nextCheckAt: new Date() },
    });
    await this.scheduler.tick();
    await wakeWorkers();
    await writeAudit(this.prisma, actor, "monitor.run", "monitor", monitor.id, { name: monitor.name });
    return this.monitorsService.requireMonitor(id);
  }

  @Mutation("cloneMonitor")
  async cloneMonitor(
    @Context() ctx: GqlContext,
    @Args("id") id: string,
    @Args("name") name?: string,
    @Args("target") target?: string,
  ) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const monitor = await this.monitorsService.clone(id, name, target);
    await writeAudit(this.prisma, actor, "monitor.clone", "monitor", monitor.id, { name: monitor.name });
    return monitor;
  }

  @Mutation("deleteMonitor")
  async deleteMonitor(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const monitor = await this.monitorsService.requireMonitor(id);
    const removed = await this.monitorsService.remove(id);
    await writeAudit(this.prisma, actor, "monitor.delete", "monitor", monitor.id, { name: monitor.name });
    return removed;
  }

  @Mutation("acknowledgeIncident")
  async acknowledgeIncident(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireUser(ctx);
    requireCsrf(ctx);
    const incident = await this.requireIncident(id);
    if (incident.status !== "OPEN") {
      throw graphqlError("BAD_USER_INPUT", "Potvrdiť sa dá len otvorený incident.");
    }
    if (incident.acknowledgedAt) {
      return incidentView(incident);
    }
    const updated = await this.prisma.client.incident.update({
      where: { id: incident.id },
      data: { acknowledgedAt: new Date(), acknowledgedByEmail: actor.email },
      include: { monitor: { select: { name: true } }, notes: { orderBy: { createdAt: "asc" } } },
    });
    const record = incidentView(updated);
    this.pubsub.publish("incidentChanged", { incidentChanged: { incident: record } });
    await writeAudit(this.prisma, actor, "incident.acknowledge", "incident", updated.id, {
      name: updated.monitor.name,
    });
    return record;
  }

  @Mutation("resolveIncident")
  async resolveIncident(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const incident = await this.requireIncident(id);
    if (incident.status === "RESOLVED") {
      throw graphqlError("BAD_USER_INPUT", "Incident už je vyriešený.");
    }
    const endedAt = new Date();
    const updated = await this.prisma.client.incident.update({
      where: { id: incident.id },
      data: {
        status: "RESOLVED",
        endedAt,
        durationMs: endedAt.getTime() - incident.startedAt.getTime(),
        resolvedByEmail: actor.email,
      },
      include: { monitor: { select: { name: true } }, notes: { orderBy: { createdAt: "asc" } } },
    });
    const record = incidentView(updated);
    this.pubsub.publish("incidentChanged", { incidentChanged: { incident: record } });
    await writeAudit(this.prisma, actor, "incident.resolve", "incident", updated.id, {
      name: updated.monitor.name,
    });
    return record;
  }

  @Mutation("addIncidentNote")
  async addIncidentNote(@Context() ctx: GqlContext, @Args("incidentId") incidentId: string, @Args("body") body: string) {
    const actor = requireUser(ctx);
    requireCsrf(ctx);
    const incident = await this.requireIncident(incidentId);
    const text = body.normalize("NFKC").trim();
    if (text.length < 2 || text.length > 500) {
      throw graphqlError("BAD_USER_INPUT", "Poznámka musí mať 2 až 500 znakov.");
    }
    const note = await this.prisma.client.incidentNote.create({
      data: { incidentId: incident.id, authorEmail: actor.email, body: text },
    });
    await writeAudit(this.prisma, actor, "incident.note", "incident", incident.id, {
      name: incident.monitor.name,
    });
    return note;
  }

  @Mutation("deleteIncident")
  async deleteIncident(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const incident = await this.requireIncident(id);
    await this.prisma.client.incident.delete({ where: { id: incident.id } });
    await writeAudit(this.prisma, actor, "incident.delete", "incident", incident.id, {
      name: incident.monitor.name,
    });
    return true;
  }

  @Mutation("deleteAllIncidents")
  async deleteAllIncidents(@Context() ctx: GqlContext) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const removed = await this.prisma.client.incident.deleteMany({
      where: { monitor: { deletedAt: null } },
    });
    await writeAudit(this.prisma, actor, "incident.delete_all", "incident", null, {
      count: removed.count,
    });
    return removed.count;
  }

  @Mutation("sendTestEmail")
  async sendTestEmail(@Context() ctx: GqlContext, @Args("monitorId") monitorId: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const monitor = await this.monitorsService.requireMonitor(monitorId);
    const idempotencyKey = `test:${monitor.id}:${Date.now()}`;
    await this.prisma.client.notificationOutbox.create({
      data: {
        idempotencyKey,
        type: "TEST",
        monitorId: monitor.id,
        payloadJson: JSON.stringify({
          monitorName: monitor.name,
          recipients: monitor.recipients.map((recipient) => recipient.email),
        }),
      },
    });
    await writeAudit(this.prisma, actor, "email.test", "monitor", monitor.id, {
      name: monitor.name,
      idempotencyKey,
    });
    return { accepted: true, idempotencyKey };
  }

  @Query("teamMembers")
  async teamMembers(@Context() ctx: GqlContext) {
    requireUser(ctx);
    const users = await this.prisma.client.user.findMany({ orderBy: { email: "asc" } });
    return users.map((user) => teamMember(user));
  }

  @Query("auditLogs")
  async auditLogs(
    @Context() ctx: GqlContext,
    @Args("filter") filter?: { action?: string; entity?: string; search?: string },
    @Args("page") page?: number,
    @Args("pageSize") pageSize?: number,
  ) {
    requireUser(ctx);
    const paging = pageArgs(page, pageSize, 12);
    const search = filter?.search?.trim();
    const where = {
      ...(filter?.action ? { action: filter.action } : {}),
      ...(filter?.entity ? { entity: filter.entity } : {}),
      ...(search
        ? {
            OR: [
              { action: { contains: search } },
              { entity: { contains: search } },
              { metadataJson: { contains: search } },
              { actor: { email: { contains: search } } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.client.auditLog.count({ where }),
      this.prisma.client.auditLog.findMany({
        where,
        include: { actor: true },
        orderBy: { createdAt: "desc" },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);
    return {
      items: items.map((item) => {
        const stored = actorFromMetadata(item.metadataJson);
        return {
          id: item.id,
          action: item.action,
          entity: item.entity,
          entityId: item.entityId,
          actorEmail: item.actor?.email ?? stored.email,
          actorRole: item.actor?.role ?? stored.role,
          summary: auditSummary(item.action, item.metadataJson),
          metadataJson: item.metadataJson,
          createdAt: item.createdAt,
        };
      }),
      page: pageInfo(total, paging.page, paging.pageSize),
    };
  }

  @Query("publicStatus")
  async publicStatus() {
    return loadPublicStatus(this.prisma);
  }

  @Query("maintenanceWindows")
  async maintenanceWindows(@Context() ctx: GqlContext) {
    requireUser(ctx);
    const now = new Date();
    const rows = await this.prisma.client.maintenanceWindow.findMany({
      include: { monitor: { select: { name: true } } },
      orderBy: { startsAt: "desc" },
      take: 100,
    });
    return rows.map((row) => ({
      id: row.id,
      monitorId: row.monitorId,
      monitorName: row.monitor?.name ?? null,
      title: row.title,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      active: row.startsAt.getTime() <= now.getTime() && row.endsAt.getTime() > now.getTime(),
    }));
  }

  @Mutation("addTeamMember")
  async addTeamMember(
    @Context() ctx: GqlContext,
    @Args("email") email: string,
    @Args("password") password: string,
    @Args("role") role: "ADMIN" | "VIEWER",
  ) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    const normalized = normalizeEmail(email);
    if (!normalized) {
      throw graphqlError("BAD_USER_INPUT", "Zadaj platný e-mail.");
    }
    assertPassword(password);
    if (role !== "ADMIN" && role !== "VIEWER") {
      throw graphqlError("BAD_USER_INPUT", "Rola musí byť ADMIN alebo VIEWER.");
    }
    const existing = await this.prisma.client.user.findUnique({ where: { email: normalized } });
    if (existing) {
      throw graphqlError("BAD_USER_INPUT", "Tento e-mail už v tíme je.");
    }
    const workspace = await this.ensureWorkspace();
    const user = await this.prisma.client.user.create({
      data: {
        email: normalized,
        role,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        onboardingCompletedAt: workspace.companyName ? new Date() : null,
      },
    });
    await writeAudit(this.prisma, actor, "team.add", "user", user.id, { email: user.email, role: user.role });
    return teamMember(user);
  }

  @Mutation("updateTeamMemberRole")
  async updateTeamMemberRole(
    @Context() ctx: GqlContext,
    @Args("id") id: string,
    @Args("role") role: "ADMIN" | "VIEWER",
  ) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    if (role !== "ADMIN" && role !== "VIEWER") {
      throw graphqlError("BAD_USER_INPUT", "Rola musí byť ADMIN alebo VIEWER.");
    }
    const user = await this.prisma.client.user.findUnique({ where: { id } });
    if (!user) {
      throw graphqlError("NOT_FOUND", "Člen tímu sa nenašiel.");
    }
    if (user.role === "ADMIN" && role === "VIEWER") {
      const admins = await this.prisma.client.user.count({ where: { role: "ADMIN" } });
      if (admins <= 1) {
        throw graphqlError("BAD_USER_INPUT", "V tíme musí ostať aspoň jeden admin.");
      }
    }
    const updated = await this.prisma.client.user.update({
      where: { id },
      data: { role },
    });
    await writeAudit(this.prisma, actor, "team.role", "user", updated.id, {
      email: updated.email,
      role: updated.role,
    });
    return teamMember(updated);
  }

  @Mutation("removeTeamMember")
  async removeTeamMember(@Context() ctx: GqlContext, @Args("id") id: string) {
    const actor = requireAdmin(ctx);
    requireCsrf(ctx);
    if (actor.id === id) {
      throw graphqlError("BAD_USER_INPUT", "Vlastný účet z tímu odobrať nemôžeš.");
    }
    const user = await this.prisma.client.user.findUnique({ where: { id } });
    if (!user) {
      throw graphqlError("NOT_FOUND", "Člen tímu sa nenašiel.");
    }
    if (user.role === "ADMIN") {
      const admins = await this.prisma.client.user.count({ where: { role: "ADMIN" } });
      if (admins <= 1) {
        throw graphqlError("BAD_USER_INPUT", "V tíme musí ostať aspoň jeden admin.");
      }
    }
    await this.prisma.client.user.delete({ where: { id } });
    await writeAudit(this.prisma, actor, "team.remove", "user", user.id, { email: user.email, role: user.role });
    return true;
  }

  @Subscription("monitorStatusChanged")
  monitorStatusChanged(@Context() ctx: GqlContext): AsyncIterator<unknown> {
    requireUser(ctx);
    return this.pubsub.asyncIterator("monitorStatusChanged");
  }

  @Subscription("incidentChanged")
  incidentChanged(@Context() ctx: GqlContext): AsyncIterator<unknown> {
    requireUser(ctx);
    return this.pubsub.asyncIterator("incidentChanged");
  }

  @Subscription("workerStatusChanged")
  workerStatusChanged(@Context() ctx: GqlContext): AsyncIterator<unknown> {
    requireUser(ctx);
    return this.pubsub.asyncIterator("workerStatusChanged");
  }

  private async requireIncident(id: string) {
    const incident = await this.prisma.client.incident.findFirst({
      where: { id, monitor: { deletedAt: null } },
      include: { monitor: { select: { name: true } }, notes: { orderBy: { createdAt: "asc" } } },
    });
    if (!incident) {
      throw graphqlError("NOT_FOUND", "Incident sa nenašiel.");
    }
    return incident;
  }

  private async ensureWorkspace() {
    return this.prisma.client.workspace.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default", companyName: "" },
    });
  }
}

export const publicScalarResolvers = {
  DateTime: dateTimeScalar,
  JSON: jsonScalar,
};

function teamMember(user: {
  id: string;
  email: string;
  displayName: string | null;
  role: "ADMIN" | "VIEWER";
  onboardingCompletedAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    onboardingCompleted: user.onboardingCompletedAt != null,
    createdAt: user.createdAt,
  };
}

let dummyPasswordHash: string | null = null;

async function dummyPasswordCheck(password: string): Promise<boolean> {
  dummyPasswordHash ??= await argon2.hash("pulsewatch-dummy-password", { type: argon2.argon2id });
  try {
    await argon2.verify(dummyPasswordHash, password);
  } catch {
    return false;
  }
  return false;
}

function normalizePublicText(value: string, max: number): string {
  return value.normalize("NFKC").replace(/\r\n/g, "\n").trim().slice(0, max);
}

function assertPassword(password: string): void {
  if (password.length < 10 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw graphqlError("BAD_USER_INPUT", "Heslo musí mať 10 až 128 znakov, písmeno aj číslo.");
  }
}

function monitorWhere(filter?: { status?: string; type?: string; search?: string; groupName?: string; tag?: string }) {
  return {
    deletedAt: null,
    ...(filter?.status ? { status: filter.status as never } : {}),
    ...(filter?.type ? { type: filter.type as never } : {}),
    ...(filter?.search ? { name: { contains: filter.search } } : {}),
    ...(filter?.groupName ? { groupName: filter.groupName } : {}),
    ...(filter?.tag ? { tags: { some: { name: filter.tag } } } : {}),
  };
}

function incidentView(row: {
  id: string;
  monitorId: string;
  status: string;
  cause: string;
  startedAt: Date;
  endedAt: Date | null;
  durationMs: number | null;
  acknowledgedAt: Date | null;
  acknowledgedByEmail: string | null;
  resolvedByEmail?: string | null;
  monitor: { name: string };
  notes?: Array<{ id: string; body: string; authorEmail: string; createdAt: Date }>;
}) {
  const notes = row.notes ?? [];
  const timeline = [
    {
      id: `${row.id}-opened`,
      kind: "OPENED",
      actorEmail: null,
      message: row.cause,
      createdAt: row.startedAt,
    },
    ...(row.acknowledgedAt
      ? [
          {
            id: `${row.id}-ack`,
            kind: "ACKNOWLEDGED",
            actorEmail: row.acknowledgedByEmail,
            message: "Incident potvrdený, pripomienky sa zastavili.",
            createdAt: row.acknowledgedAt,
          },
        ]
      : []),
    ...notes.map((note) => ({
      id: note.id,
      kind: "NOTE",
      actorEmail: note.authorEmail,
      message: note.body,
      createdAt: note.createdAt,
    })),
    ...(row.endedAt
      ? [
          {
            id: `${row.id}-ended`,
            kind: row.resolvedByEmail ? "RESOLVED" : "RECOVERED",
            actorEmail: row.resolvedByEmail ?? null,
            message: row.resolvedByEmail ? "Incident vyriešil admin." : "Služba sa obnovila.",
            createdAt: row.endedAt,
          },
        ]
      : []),
  ].sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
  return { ...row, monitorName: row.monitor.name, notes, timeline };
}

async function wakeWorkers(): Promise<void> {
  const raw = process.env["WORKER_WAKE_URLS"] ?? "http://127.0.0.1:3001";
  const token = process.env["SERVICE_TOKEN"] ?? "dev-service-token";
  await Promise.allSettled(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((base) =>
        fetch(`${base.replace(/\/$/, "")}/internal/wake`, {
          method: "POST",
          headers: { [SERVICE_TOKEN_HEADER]: token },
          signal: AbortSignal.timeout(1500),
        }),
      ),
  );
}

function pageArgs(page?: number, pageSize?: number, fallbackSize = 8) {
  const safePage = Math.max(1, page ?? 1);
  const safeSize = Math.min(50, Math.max(1, pageSize ?? fallbackSize));
  return { page: safePage, pageSize: safeSize, skip: (safePage - 1) * safeSize, take: safeSize };
}

function pageInfo(total: number, page: number, pageSize: number) {
  return { total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}
