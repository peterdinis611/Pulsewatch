import { Inject } from "@nestjs/common";
import { Args, Parent, ResolveField, Resolver } from "@nestjs/graphql";
import type { Monitor } from "@pulsewatch/db";
import { decryptSecret } from "./crypto";
import { PrismaService } from "./prisma.service";
import { windowStart, type AvailabilityWindow } from "./window";
import { daysUntil } from "./ssl";

@Resolver("Monitor")
export class MonitorFieldsResolver {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @ResolveField("headers")
  headers(
    @Parent()
    monitor: Monitor & { headers?: Array<{ name: string; sensitive: boolean; valueEncrypted: string }> },
  ) {
    return (monitor.headers ?? []).map((header) => ({
      name: header.name,
      sensitive: header.sensitive,
      value: header.sensitive ? null : decryptSecret(header.valueEncrypted),
    }));
  }

  @ResolveField("recipients")
  recipients(@Parent() monitor: Monitor & { recipients?: Array<{ email: string }> }) {
    return monitor.recipients ?? [];
  }

  @ResolveField("tags")
  async tags(@Parent() monitor: Monitor & { tags?: Array<{ name: string }> }) {
    if (monitor.tags) {
      return monitor.tags.map((tag) => tag.name);
    }
    const rows = await this.prisma.client.monitorTag.findMany({
      where: { monitorId: monitor.id },
      orderBy: { name: "asc" },
    });
    return rows.map((row) => row.name);
  }

  @ResolveField("heartbeatUrl")
  heartbeatUrl(@Parent() monitor: Monitor): string | null {
    if (!monitor.heartbeatToken) {
      return null;
    }
    const base = process.env["PUBLIC_API_URL"] ?? "http://localhost:3000";
    return `${base}/heartbeat/${monitor.heartbeatToken}`;
  }

  @ResolveField("openIncident")
  async openIncident(@Parent() monitor: Monitor) {
    return this.prisma.client.incident.findFirst({
      where: { monitorId: monitor.id, status: "OPEN" },
    });
  }

  @ResolveField("availability")
  async availability(@Parent() monitor: Monitor, @Args("window") window: AvailabilityWindow) {
    const since = windowStart(window);
    const checksTotal = await this.prisma.client.checkResult.count({
      where: { monitorId: monitor.id, applied: true, checkedAt: { gte: since } },
    });
    const checksFailed = await this.prisma.client.checkResult.count({
      where: { monitorId: monitor.id, applied: true, success: false, checkedAt: { gte: since } },
    });
    return {
      window,
      ratio: checksTotal === 0 ? 1 : (checksTotal - checksFailed) / checksTotal,
      checksTotal,
      checksFailed,
    };
  }

  @ResolveField("latencySeries")
  async latencySeries(@Parent() monitor: Monitor, @Args("window") window: AvailabilityWindow) {
    const results = await this.prisma.client.checkResult.findMany({
      where: { monitorId: monitor.id, checkedAt: { gte: windowStart(window) } },
      orderBy: { checkedAt: "asc" },
      take: 300,
    });
    return results.map((result) => ({
      checkedAt: result.checkedAt,
      latencyMs: result.latencyMs,
      success: result.success,
    }));
  }

  @ResolveField("incidents")
  incidents(@Parent() monitor: Monitor, @Args("limit") limit = 50) {
    return this.prisma.client.incident.findMany({
      where: { monitorId: monitor.id },
      orderBy: { startedAt: "desc" },
      take: limit,
    });
  }

  @ResolveField("recentResults")
  recentResults(@Parent() monitor: Monitor, @Args("limit") limit = 50) {
    return this.prisma.client.checkResult.findMany({
      where: { monitorId: monitor.id },
      orderBy: { checkedAt: "desc" },
      take: limit,
    });
  }

  @ResolveField("sslObservation")
  async sslObservation(@Parent() monitor: Monitor): Promise<{
    id: string;
    monitorId: string;
    fingerprint: string;
    notAfter: Date;
    daysRemaining: number;
    expiryNotifiedAt: Date | null;
    observedAt: Date;
  } | null> {
    const observation = await this.prisma.client.sslObservation.findFirst({
      where: { monitorId: monitor.id },
      orderBy: { observedAt: "desc" },
    });
    if (!observation) {
      return null;
    }
    return { ...observation, daysRemaining: daysUntil(observation.notAfter) };
  }

  @ResolveField("notifications")
  async notifications(@Parent() monitor: Monitor, @Args("limit") limit = 10) {
    const items = await this.prisma.client.notificationOutbox.findMany({
      where: { monitorId: monitor.id },
      include: { deliveries: true },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return items.map((item) => ({ ...item, monitorName: monitor.name }));
  }
}
