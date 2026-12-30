import { Inject } from "@nestjs/common";
import { Args, Parent, ResolveField, Resolver } from "@nestjs/graphql";
import type { Worker } from "@pulsewatch/db";
import { PrismaService } from "./prisma.service";

@Resolver("Worker")
export class WorkerFieldsResolver {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @ResolveField("recentResults")
  async recentResults(@Parent() worker: Worker, @Args("limit") limit = 12) {
    const results = await this.prisma.client.checkResult.findMany({
      where: { workerInstanceId: worker.instanceId },
      include: { monitor: true },
      orderBy: { checkedAt: "desc" },
      take: limit,
    });
    return results.map((result) => ({
      id: result.id,
      checkId: result.checkId,
      monitorId: result.monitorId,
      monitorName: result.monitor.name,
      success: result.success,
      latencyMs: result.latencyMs,
      errorMessage: result.errorMessage,
      checkedAt: result.checkedAt,
      applied: result.applied,
    }));
  }
}
