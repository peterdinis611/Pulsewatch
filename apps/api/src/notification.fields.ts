import { Inject } from "@nestjs/common";
import { Parent, ResolveField, Resolver } from "@nestjs/graphql";
import { PrismaService } from "./prisma.service";

@Resolver("Notification")
export class NotificationFieldsResolver {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @ResolveField("deliveries")
  deliveries(@Parent() notification: { id: string; deliveries?: unknown[] }) {
    if (notification.deliveries) {
      return notification.deliveries;
    }
    return this.prisma.client.notificationDelivery.findMany({
      where: { outboxId: notification.id },
      orderBy: { sentAt: "desc" },
    });
  }

  @ResolveField("monitorName")
  async monitorName(@Parent() notification: { monitorId: string | null; monitorName?: string | null }) {
    if (notification.monitorName !== undefined) {
      return notification.monitorName;
    }
    if (!notification.monitorId) {
      return null;
    }
    const monitor = await this.prisma.client.monitor.findUnique({
      where: { id: notification.monitorId },
      select: { name: true },
    });
    return monitor?.name ?? null;
  }
}
