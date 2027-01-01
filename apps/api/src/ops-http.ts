import type { INestApplication } from "@nestjs/common";
import type { Request, Response } from "express";
import { resolveSession } from "./auth";
import { clientIp } from "./security";
import { consumeRateLimit } from "./rate-limit";
import { PrismaService } from "./prisma.service";
import { SchedulerService } from "./scheduler.service";
import { loadPublicStatus, statusBadgeSvg } from "./public-status";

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
}

async function requireExportUser(prisma: PrismaService, req: Request, res: Response): Promise<boolean> {
  const session = await resolveSession(prisma, req);
  if (!session) {
    res.status(401).json({ error: "Prihlásenie je povinné." });
    return false;
  }
  return true;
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
