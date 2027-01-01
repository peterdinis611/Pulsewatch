import type { PrismaService } from "./prisma.service";
import { utcDay } from "./retention";

export interface SlaMonitorRow {
  monitorId: string;
  monitorName: string;
  type: string;
  checksTotal: number;
  checksFailed: number;
  availabilityRatio: number;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
}

export interface SlaReportPayload {
  windowDays: number;
  from: Date;
  to: Date;
  checksTotal: number;
  checksFailed: number;
  availabilityRatio: number;
  monitors: SlaMonitorRow[];
}

export function clampSlaDays(days?: number | null): number {
  const value = days == null ? 30 : Math.trunc(days);
  if (!Number.isFinite(value)) {
    return 30;
  }
  return Math.min(90, Math.max(1, value));
}

export function availabilityRatio(checksTotal: number, checksFailed: number): number {
  return checksTotal === 0 ? 1 : (checksTotal - checksFailed) / checksTotal;
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[rank] ?? null;
}

export async function loadSlaReport(prisma: PrismaService, days?: number | null, now = new Date()): Promise<SlaReportPayload> {
  const windowDays = clampSlaDays(days);
  const from = new Date(now.getTime() - windowDays * 86_400_000);
  const monitors = await prisma.client.monitor.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, type: true },
    orderBy: { name: "asc" },
  });
  const rows: SlaMonitorRow[] = [];
  for (const monitor of monitors) {
    const [results, daily] = await Promise.all([
      prisma.client.checkResult.findMany({
        where: { monitorId: monitor.id, applied: true, checkedAt: { gte: from, lte: now } },
        select: { success: true, latencyMs: true, checkedAt: true },
      }),
      prisma.client.monitorDailyStat.findMany({
        where: { monitorId: monitor.id, day: { gte: utcDay(from) } },
      }),
    ]);
    const daysWithRaw = new Set(results.map((row) => utcDay(row.checkedAt).toISOString()));
    const archived = daily.filter((row) => !daysWithRaw.has(utcDay(row.day).toISOString()));
    const rawFailed = results.filter((row) => !row.success).length;
    const dailyTotal = archived.reduce((sum, row) => sum + row.checksTotal, 0);
    const dailyFailed = archived.reduce((sum, row) => sum + row.checksFailed, 0);
    const checksTotal = results.length + dailyTotal;
    const checksFailed = rawFailed + dailyFailed;
    const latencies = results.map((row) => row.latencyMs).filter((value): value is number => value != null);
    rows.push({
      monitorId: monitor.id,
      monitorName: monitor.name,
      type: monitor.type,
      checksTotal,
      checksFailed,
      availabilityRatio: availabilityRatio(checksTotal, checksFailed),
      latencyP50Ms: percentile(latencies, 50) ?? weightedDaily(archived, "latencyP50Ms"),
      latencyP95Ms: percentile(latencies, 95) ?? weightedDaily(archived, "latencyP95Ms"),
    });
  }
  const checksTotal = rows.reduce((sum, row) => sum + row.checksTotal, 0);
  const checksFailed = rows.reduce((sum, row) => sum + row.checksFailed, 0);
  return {
    windowDays,
    from,
    to: now,
    checksTotal,
    checksFailed,
    availabilityRatio: availabilityRatio(checksTotal, checksFailed),
    monitors: rows,
  };
}

function weightedDaily(
  daily: Array<{ checksTotal: number; latencyP50Ms: number | null; latencyP95Ms: number | null }>,
  key: "latencyP50Ms" | "latencyP95Ms",
): number | null {
  const usable = daily.filter((row) => row[key] != null && row.checksTotal > 0);
  if (usable.length === 0) {
    return null;
  }
  const total = usable.reduce((sum, row) => sum + row.checksTotal, 0);
  const weighted = usable.reduce((sum, row) => sum + (row[key] ?? 0) * row.checksTotal, 0);
  return Math.round(weighted / total);
}
