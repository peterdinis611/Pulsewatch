import type { INestApplication } from "@nestjs/common";
import { CSRF_HEADER } from "@pulsewatch/shared";
import express, { type Request, type Response } from "express";
import { resolveSession } from "./auth";
import { writeAudit } from "./audit";
import { detectLogoMime, LOGO_MAX_BYTES } from "./logo";
import { clientIp } from "./security";
import { consumeRateLimit } from "./rate-limit";
import { PrismaService } from "./prisma.service";
import { SchedulerService } from "./scheduler.service";
import { loadPublicStatus, statusBadgeSvg } from "./public-status";
import { loadSlaReport } from "./sla";
import { safeEqual } from "./security";

const TOKEN = /^[a-f0-9]{32,64}$/;

export function mountOpsHttp(app: INestApplication): void {
  const prisma = app.get(PrismaService);
  const scheduler = app.get(SchedulerService);
  const http = app.getHttpAdapter().getInstance();

  const heartbeat = async (req: Request, res: Response) => {
    const token = String(req.params["token"] ?? "");
    const ip = clientIp(req);
    if (!consumeRateLimit(`heartbeat:${ip}`, 120, 60_000) || !consumeRateLimit(`heartbeat:${token}`, 60, 60_000)) {
      res.status(429).json({ error: "Príliš veľa heartbeatov." });
      return;
    }
    if (!TOKEN.test(token)) {
      res.status(404).json({ error: "Neznámy heartbeat." });
      return;
    }
    const result = await scheduler.ingestHeartbeat(token);
    if (!result) {
      res.status(404).json({ error: "Neznámy heartbeat." });
      return;
    }
    res.status(200).json(result);
  };

  http.post("/heartbeat/:token", heartbeat);
  http.get("/heartbeat/:token", heartbeat);

  http.get("/public/status-badge.svg", async (_req: Request, res: Response) => {
    const status = await loadPublicStatus(prisma);
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.status(200).send(statusBadgeSvg(status));
  });

  http.get("/public/logo", async (_req: Request, res: Response) => {
    const workspace = await prisma.client.workspace.findUnique({ where: { id: "default" } });
    if (!workspace?.publicLogo || workspace.publicLogo.length === 0) {
      res.status(404).json({ error: "Logo nie je nastavené." });
      return;
    }
    const mime = workspace.publicLogoMime ?? detectLogoMime(Buffer.from(workspace.publicLogo)) ?? "application/octet-stream";
    res.setHeader("Content-Type", mime);
    res.setHeader("Cache-Control", "public, max-age=60");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.status(200).send(Buffer.from(workspace.publicLogo));
  });

  http.post(
    "/workspace/logo",
    express.raw({ type: () => true, limit: LOGO_MAX_BYTES }),
    async (req: Request, res: Response) => {
      const actor = await requireAdminSession(prisma, req, res);
      if (!actor) {
        return;
      }
      if (!consumeRateLimit(`logo:${actor.user.id}`, 8, 15 * 60 * 1000)) {
        res.status(429).json({ error: "Príliš veľa nahratí loga." });
        return;
      }
      const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (bytes.length === 0 || bytes.length > LOGO_MAX_BYTES) {
        res.status(400).json({ error: "Logo musí byť PNG, JPEG alebo WebP do 256 kB." });
        return;
      }
      const mime = detectLogoMime(bytes);
      if (!mime) {
        res.status(400).json({ error: "Logo musí byť PNG, JPEG alebo WebP. SVG sa neprijíma." });
        return;
      }
      const stored = Uint8Array.from(bytes);
      await prisma.client.workspace.upsert({
        where: { id: "default" },
        update: { publicLogo: stored, publicLogoMime: mime },
        create: { id: "default", companyName: "", publicLogo: stored, publicLogoMime: mime },
      });
      await writeAudit(prisma, actor.user, "workspace.logo", "workspace", "default", { mime, bytes: bytes.length });
      res.status(200).json({ ok: true, hasPublicLogo: true });
    },
  );

  http.delete("/workspace/logo", async (req: Request, res: Response) => {
    const actor = await requireAdminSession(prisma, req, res);
    if (!actor) {
      return;
    }
    await prisma.client.workspace.updateMany({
      where: { id: "default" },
      data: { publicLogo: null, publicLogoMime: null },
    });
    await writeAudit(prisma, actor.user, "workspace.logo", "workspace", "default", { removed: true });
    res.status(200).json({ ok: true, hasPublicLogo: false });
  });

  http.get("/export/checks.csv", async (req: Request, res: Response) => {
    if (!(await requireExportUser(prisma, req, res))) {
      return;
    }
    const rows = await prisma.client.checkResult.findMany({
      where: { monitor: { deletedAt: null } },
      include: { monitor: { select: { name: true, type: true } } },
      orderBy: { checkedAt: "desc" },
      take: 20_000,
    });
    sendCsv(res, "pulsewatch-kontroly.csv", [
      ["monitor", "typ", "cas", "uspech", "latencia_ms", "http", "chyba"],
      ...rows.map((row) => [
        row.monitor.name,
        row.monitor.type,
        row.checkedAt.toISOString(),
        row.success ? "ano" : "nie",
        row.latencyMs ?? "",
        row.statusCode ?? "",
        row.errorMessage ?? row.errorCode ?? "",
      ]),
    ]);
  });

  http.get("/export/incidents.csv", async (req: Request, res: Response) => {
    if (!(await requireExportUser(prisma, req, res))) {
      return;
    }
    const rows = await prisma.client.incident.findMany({
      where: { monitor: { deletedAt: null } },
      include: { monitor: { select: { name: true } } },
      orderBy: { startedAt: "desc" },
      take: 10_000,
    });
    sendCsv(res, "pulsewatch-incidenty.csv", [
      ["monitor", "stav", "pricina", "zaciatok", "koniec", "trvanie_ms", "potvrdil", "potvrdene"],
      ...rows.map((row) => [
        row.monitor.name,
        row.status,
        row.cause,
        row.startedAt.toISOString(),
        row.endedAt?.toISOString() ?? "",
        row.durationMs ?? "",
        row.acknowledgedByEmail ?? "",
        row.acknowledgedAt?.toISOString() ?? "",
      ]),
    ]);
  });

  http.get("/export/sla.csv", async (req: Request, res: Response) => {
    if (!(await requireExportUser(prisma, req, res))) {
      return;
    }
    const days = Number(req.query["days"] ?? 30);
    const report = await loadSlaReport(prisma, Number.isFinite(days) ? days : 30);
    sendCsv(res, "pulsewatch-sla.csv", [
      ["monitor", "typ", "od", "do", "kontroly", "zlyhania", "dostupnost", "p50_ms", "p95_ms"],
      [
        "SPOLU",
        "",
        report.from.toISOString(),
        report.to.toISOString(),
        report.checksTotal,
        report.checksFailed,
        report.availabilityRatio.toFixed(4),
        "",
        "",
      ],
      ...report.monitors.map((row) => [
        row.monitorName,
        row.type,
        report.from.toISOString(),
        report.to.toISOString(),
        row.checksTotal,
        row.checksFailed,
        row.availabilityRatio.toFixed(4),
        row.latencyP50Ms ?? "",
        row.latencyP95Ms ?? "",
      ]),
    ]);
  });
}

async function requireExportUser(prisma: PrismaService, req: Request, res: Response): Promise<boolean> {
  const session = await resolveSession(prisma, req);
  if (!session) {
    res.status(401).json({ error: "Prihlásenie je povinné." });
    return false;
  }
  return true;
}

async function requireAdminSession(
  prisma: PrismaService,
  req: Request,
  res: Response,
): Promise<{ user: { id: string; email: string; role: "ADMIN" | "VIEWER" }; csrfSecret: string } | null> {
  const session = await resolveSession(prisma, req);
  if (!session) {
    res.status(401).json({ error: "Prihlásenie je povinné." });
    return null;
  }
  if (session.user.role !== "ADMIN") {
    res.status(403).json({ error: "Logo môže meniť len admin." });
    return null;
  }
  const header = req.header(CSRF_HEADER);
  if (!header || !safeEqual(header, session.csrfSecret)) {
    res.status(403).json({ error: "CSRF token chýba alebo nesedí." });
    return null;
  }
  return { user: session.user, csrfSecret: session.csrfSecret };
}

function sendCsv(res: Response, filename: string, rows: Array<Array<string | number>>): void {
  const body = rows.map((row) => row.map(csvCell).join(",")).join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.status(200).send(`\uFEFF${body}\n`);
}

function csvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
