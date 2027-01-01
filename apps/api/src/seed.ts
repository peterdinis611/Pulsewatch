import * as argon2 from "argon2";
import { PrismaService } from "./prisma.service";
import { logger } from "./logger";
import { writeAudit } from "./audit";

export async function seedUsers(prisma: PrismaService): Promise<void> {
  const adminEmail = process.env["ADMIN_EMAIL"] ?? "tina.r@example.net";
  const adminPassword = process.env["ADMIN_PASSWORD"] ?? "PulsewatchAdmin1!";
  const viewerEmail = process.env["VIEWER_EMAIL"] ?? "zoe.m@example.net";
  const viewerPassword = process.env["VIEWER_PASSWORD"] ?? "PulsewatchViewer1!";

  await upsertUser(prisma, adminEmail, adminPassword, "ADMIN", "Tina");
  await upsertUser(prisma, viewerEmail, viewerPassword, "VIEWER", "Zoe");
  await prisma.client.user.updateMany({
    where: { email: { in: [adminEmail, viewerEmail] }, onboardingCompletedAt: null },
    data: { onboardingCompletedAt: new Date() },
  });
  await prisma.client.user.updateMany({
    where: { email: adminEmail, displayName: null },
    data: { displayName: "Tina" },
  });
  await prisma.client.user.updateMany({
    where: { email: viewerEmail, displayName: null },
    data: { displayName: "Zoe" },
  });
  await prisma.client.user.updateMany({
    where: { email: "onboarding.nova@example.net", displayName: null },
    data: { displayName: "Nova" },
  });
  await prisma.client.user.updateMany({
    where: { lastLoginAt: null },
    data: { lastLoginAt: new Date() },
  });
  const workspace = await prisma.client.workspace.findUnique({ where: { id: "default" } });
  if (!workspace) {
    await prisma.client.workspace.create({ data: { id: "default", companyName: "Pulsewatch tím" } });
  } else if (!workspace.companyName) {
    await prisma.client.workspace.update({
      where: { id: "default" },
      data: { companyName: "Pulsewatch tím" },
    });
  }
  await seedDemoMonitors(prisma, adminEmail);
  await repairDemoTargets(prisma);
  await seedDemoTaxonomy(prisma);
  await seedDemoOps(prisma, adminEmail);
  await seedDemoDetails(prisma, adminEmail);
  await seedDemoAudit(prisma, adminEmail, viewerEmail);
  logger.info({ adminEmail, viewerEmail }, "seeded local users");
}

async function seedDemoMonitors(prisma: PrismaService, adminEmail: string): Promise<void> {
  const existing = await prisma.client.monitor.count({ where: { deletedAt: null } });
  if (existing > 0) {
    return;
  }
  const demos = [
    { name: "API health", type: "HTTP" as const, target: "http://localhost:3000/health" },
    { name: "Web dashboard", type: "HTTP" as const, target: "http://localhost:4173/" },
    { name: "SQLite TCP", type: "TCP" as const, target: "127.0.0.1:1" },
  ];
  for (const demo of demos) {
    await prisma.client.monitor.create({
      data: {
        name: demo.name,
        type: demo.type,
        target: demo.target,
        httpMethod: demo.type === "HTTP" ? "GET" : null,
        expectedStatus: demo.type === "HTTP" ? 200 : null,
        status: "UNKNOWN",
        recipients: { create: [{ email: adminEmail }] },
      },
    });
  }
}

async function seedDemoTaxonomy(prisma: PrismaService): Promise<void> {
  const monitors = await prisma.client.monitor.findMany({
    where: { deletedAt: null },
    include: { tags: true },
    orderBy: { name: "asc" },
  });
  for (const [index, monitor] of monitors.entries()) {
    if (monitor.groupName || monitor.tags.length > 0) {
      continue;
    }
    const groupName = index % 2 === 0 ? "Jadro" : "Okolie";
    const tag = index % 2 === 0 ? "produkcia" : "interné";
    await prisma.client.monitor.update({
      where: { id: monitor.id },
      data: {
        groupName,
        tags: { create: [{ name: tag }] },
      },
    });
  }
}

async function repairDemoTargets(prisma: PrismaService): Promise<void> {
  await prisma.client.monitor.updateMany({
    where: { deletedAt: null, name: "Web dashboard", target: { in: ["http://localhost:5173/", "http://127.0.0.1:5173/"] } },
    data: { target: "http://localhost:4173/" },
  });
  await prisma.client.monitor.updateMany({
    where: { deletedAt: null, name: "TLS certifikát", target: { in: ["https://localhost:3000", "https://127.0.0.1:3000"] } },
    data: { target: "https://example.com" },
  });
}

async function seedDemoOps(prisma: PrismaService, adminEmail: string): Promise<void> {
  const existing = await prisma.client.notificationOutbox.findUnique({
    where: { idempotencyKey: "seed-ops-v1" },
  });
  if (existing) {
    return;
  }
  const monitor = await prisma.client.monitor.findFirst({
    where: { deletedAt: null },
    orderBy: { name: "asc" },
  });
  if (!monitor) {
    return;
  }
  const startedAt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const endedAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const incident = await prisma.client.incident.create({
    data: {
      monitorId: monitor.id,
      status: "RESOLVED",
      cause: "HTTP timeout after 10000 ms",
      startedAt,
      endedAt,
      durationMs: endedAt.getTime() - startedAt.getTime(),
    },
  });
  await prisma.client.checkResult.createMany({
    data: [1, 2, 3, 4, 5].map((index) => ({
      checkId: `seed-check-${monitor.id}-${index}`,
      monitorId: monitor.id,
      sequence: index,
      success: index !== 3,
      latencyMs: 80 + index * 12,
      statusCode: index === 3 ? 504 : 200,
      errorCode: index === 3 ? "TIMEOUT" : null,
      errorMessage: index === 3 ? "timeout" : null,
      checkedAt: new Date(Date.now() - (6 - index) * 10 * 60 * 1000),
      applied: true,
    })),
  });
  const sent = await prisma.client.notificationOutbox.create({
    data: {
      idempotencyKey: `seed-down-${incident.id}`,
      type: "DOWN",
      monitorId: monitor.id,
      incidentId: incident.id,
      payloadJson: JSON.stringify({ monitorName: monitor.name, cause: incident.cause }),
      status: "SENT",
      attemptCount: 1,
    },
  });
  await prisma.client.notificationDelivery.create({
    data: {
      outboxId: sent.id,
      idempotencyKey: sent.idempotencyKey,
      recipient: adminEmail,
      status: "SENT",
      providerId: "seed-smtp-1",
      sentAt: startedAt,
    },
  });
  const recovered = await prisma.client.notificationOutbox.create({
    data: {
      idempotencyKey: `seed-recovery-${incident.id}`,
      type: "RECOVERY",
      monitorId: monitor.id,
      incidentId: incident.id,
      payloadJson: JSON.stringify({ monitorName: monitor.name }),
      status: "SENT",
      attemptCount: 1,
    },
  });
  await prisma.client.notificationDelivery.create({
    data: {
      outboxId: recovered.id,
      idempotencyKey: recovered.idempotencyKey,
      recipient: adminEmail,
      status: "SENT",
      providerId: "seed-smtp-2",
      sentAt: endedAt,
    },
  });
  await prisma.client.notificationOutbox.create({
    data: {
      idempotencyKey: `seed-pending-${monitor.id}`,
      type: "REMINDER",
      monitorId: monitor.id,
      incidentId: incident.id,
      payloadJson: JSON.stringify({ monitorName: monitor.name }),
      status: "PENDING",
      attemptCount: 0,
      nextAttemptAt: new Date(),
    },
  });
  await prisma.client.notificationOutbox.create({
    data: {
      idempotencyKey: "seed-ops-v1",
      type: "TEST",
      monitorId: monitor.id,
      payloadJson: JSON.stringify({ seeded: true }),
      status: "SENT",
      attemptCount: 1,
    },
  });
  await prisma.client.notificationOutbox.create({
    data: {
      idempotencyKey: `seed-failed-${monitor.id}`,
      type: "TEST",
      monitorId: monitor.id,
      payloadJson: JSON.stringify({ monitorName: monitor.name, recipients: [adminEmail] }),
      status: "FAILED",
      attemptCount: 3,
      lastError: "SMTP 451 mailbox unavailable",
      nextAttemptAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });
}

async function seedDemoDetails(prisma: PrismaService, adminEmail: string): Promise<void> {
  const monitor = await prisma.client.monitor.findFirst({
    where: { deletedAt: null },
    orderBy: { name: "asc" },
  });
  if (!monitor) {
    return;
  }
  const applied = await prisma.client.checkResult.findMany({
    where: { monitorId: monitor.id, applied: true },
    orderBy: { sequence: "asc" },
  });
  if (applied.length > 0) {
    let consecutiveFailures = 0;
    let consecutiveSuccesses = 0;
    for (const result of applied) {
      if (result.success) {
        consecutiveSuccesses += 1;
        consecutiveFailures = 0;
      } else {
        consecutiveFailures += 1;
        consecutiveSuccesses = 0;
      }
    }
    const last = applied[applied.length - 1];
    await prisma.client.monitor.update({
      where: { id: monitor.id },
      data: {
        consecutiveFailures,
        consecutiveSuccesses,
        appliedSequence: last?.sequence ?? 0,
        lastCheckedAt: last?.checkedAt ?? monitor.lastCheckedAt,
        lastLatencyMs: last?.latencyMs ?? monitor.lastLatencyMs,
        nextCheckAt: new Date(Date.now() + monitor.intervalSeconds * 1000),
      },
    });
  }
  await seedSslMonitor(prisma, adminEmail, {
    name: "TLS certifikát",
    target: "https://example.com",
    daysRemaining: 18,
    fingerprint: "SHA256:8f2c1a9d4e7b0c3a6d5e8f1b2c4a7d9e0f3b6c8a1d4e7f0b3c6a9d2e5f8a1b4",
  });
  await seedSslMonitor(prisma, adminEmail, {
    name: "CDN certifikát",
    target: "https://cdn.example.com",
    daysRemaining: 7,
    fingerprint: "SHA256:1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809",
  });
}

async function seedSslMonitor(
  prisma: PrismaService,
  adminEmail: string,
  demo: { name: string; target: string; daysRemaining: number; fingerprint: string },
): Promise<void> {
  const existing = await prisma.client.monitor.findFirst({
    where: { deletedAt: null, name: demo.name, type: "SSL" },
  });
  if (existing) {
    return;
  }
  const notAfter = new Date(Date.now() + demo.daysRemaining * 24 * 60 * 60 * 1000);
  const sslMonitor = await prisma.client.monitor.create({
    data: {
      name: demo.name,
      type: "SSL",
      target: demo.target,
      status: "UP",
      lastCheckedAt: new Date(),
      lastLatencyMs: 64,
      consecutiveSuccesses: 4,
      appliedSequence: 1,
      nextCheckAt: new Date(Date.now() + 60_000),
      recipients: { create: [{ email: adminEmail }] },
      sslObservations: {
        create: {
          fingerprint: demo.fingerprint,
          notAfter,
          daysRemaining: demo.daysRemaining,
        },
      },
    },
  });
  await prisma.client.checkResult.create({
    data: {
      checkId: `seed-ssl-${sslMonitor.id}`,
      monitorId: sslMonitor.id,
      sequence: 1,
      success: true,
      latencyMs: 64,
      sslDaysRemaining: demo.daysRemaining,
      sslFingerprint: demo.fingerprint,
      checkedAt: new Date(),
      applied: true,
    },
  });
}

async function seedDemoAudit(prisma: PrismaService, adminEmail: string, viewerEmail: string): Promise<void> {
  const existing = await prisma.client.auditLog.count();
  if (existing > 0) {
    return;
  }
  const admin = await prisma.client.user.findUnique({ where: { email: adminEmail } });
  const viewer = await prisma.client.user.findUnique({ where: { email: viewerEmail } });
  const monitor = await prisma.client.monitor.findFirst({
    where: { deletedAt: null },
    orderBy: { name: "asc" },
  });
  if (!admin || !viewer) {
    return;
  }
  await writeAudit(prisma, admin, "auth.login", "user", admin.id, { email: admin.email });
  if (monitor) {
    await writeAudit(prisma, admin, "monitor.create", "monitor", monitor.id, {
      name: monitor.name,
      type: monitor.type,
    });
    await writeAudit(prisma, admin, "email.test", "monitor", monitor.id, { name: monitor.name });
  }
  await writeAudit(prisma, admin, "team.add", "user", viewer.id, { email: viewer.email, role: viewer.role });
}

async function upsertUser(
  prisma: PrismaService,
  email: string,
  password: string,
  role: "ADMIN" | "VIEWER",
  displayName: string,
): Promise<void> {
  const existing = await prisma.client.user.findUnique({ where: { email } });
  if (existing) {
    return;
  }
  await prisma.client.user.create({
    data: {
      email,
      displayName,
      role,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
    },
  });
}
