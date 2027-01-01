import { Inject, Injectable } from "@nestjs/common";
import { percentile } from "./sla";
import { PrismaService } from "./prisma.service";
import { logger } from "./logger";
import { dayFullyExpired, nextUtcDay, retentionCutoff, utcDay } from "./retention";

@Injectable()
export class RetentionService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async apply(now = new Date()): Promise<{ days: number; deleted: number }> {
    const cutoff = retentionCutoff(now);
    const old = await this.prisma.client.checkResult.findMany({
      where: { checkedAt: { lt: cutoff } },
      select: { monitorId: true, checkedAt: true },
    });
    const keys = new Map<string, { monitorId: string; day: Date }>();
    for (const row of old) {
      const day = utcDay(row.checkedAt);
      keys.set(`${row.monitorId}:${day.toISOString()}`, { monitorId: row.monitorId, day });
    }
    let days = 0;
    let deleted = 0;
    for (const item of keys.values()) {
      if (!dayFullyExpired(item.day, cutoff)) {
        continue;
      }
      const dayEnd = nextUtcDay(item.day);
      const rows = await this.prisma.client.checkResult.findMany({
        where: { monitorId: item.monitorId, checkedAt: { gte: item.day, lt: dayEnd } },
        select: { applied: true, success: true, latencyMs: true },
      });
      const applied = rows.filter((row) => row.applied);
      if (applied.length > 0) {
        const checksFailed = applied.filter((row) => !row.success).length;
        const latencies = applied.map((row) => row.latencyMs).filter((value): value is number => value != null);
        await this.prisma.client.monitorDailyStat.upsert({
          where: { monitorId_day: { monitorId: item.monitorId, day: item.day } },
          update: {
            checksTotal: applied.length,
            checksFailed,
            availabilityRatio: (applied.length - checksFailed) / applied.length,
            latencyP50Ms: percentile(latencies, 50),
            latencyP95Ms: percentile(latencies, 95),
          },
          create: {
            monitorId: item.monitorId,
            day: item.day,
            checksTotal: applied.length,
            checksFailed,
            availabilityRatio: (applied.length - checksFailed) / applied.length,
            latencyP50Ms: percentile(latencies, 50),
            latencyP95Ms: percentile(latencies, 95),
          },
        });
      }
      const removed = await this.prisma.client.checkResult.deleteMany({
        where: { monitorId: item.monitorId, checkedAt: { gte: item.day, lt: dayEnd } },
      });
      days += 1;
      deleted += removed.count;
    }
    if (deleted > 0) {
      logger.info({ days, deleted, cutoff: cutoff.toISOString() }, "retention aggregated old checks");
    }
    return { days, deleted };
  }
}
