import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { applyCheckResult, type MonitorKind, type MonitorStatus } from "@pulsewatch/core";
import type { Monitor, Prisma } from "@pulsewatch/db";
import { DEFAULT_LEASE_TTL_MS, WORKER_STALE_MS } from "@pulsewatch/shared";
import { GraphQLError } from "graphql";
import { decryptSecret } from "./crypto";
import { PrismaService } from "./prisma.service";
import { PubSub } from "./pubsub";

export interface LeaseJobsInput {
  workerInstanceId: string;
  capacity: number;
}

export interface ReportCheckResultInput {
  checkId: string;
  workerInstanceId: string;
  success: boolean;
  latencyMs?: number | null;
  statusCode?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  sslDaysRemaining?: number | null;
  sslFingerprint?: string | null;
  sslNotAfter?: Date | string | null;
  checkedAt: Date | string;
}

@Injectable()
export class SchedulerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pubsub: PubSub,
  ) {}

  async leaseJobs(input: LeaseJobsInput) {
    const workerInstanceId = input.workerInstanceId.trim();
    const capacity = Math.max(0, Math.min(Math.floor(input.capacity), 32));
    if (!workerInstanceId) {
      throw new GraphQLError("workerInstanceId is required", { extensions: { code: "BAD_USER_INPUT" } });
    }
    if (capacity === 0) {
      return { jobs: [], leaseTtlMs: leaseTtlMs() };
    }

    const now = new Date();
    const leaseUntil = new Date(now.getTime() + leaseTtlMs());

    const leased = await this.prisma.client.$transaction(async (tx) => {
      await tx.checkJob.updateMany({
        where: { status: "LEASED", leaseUntil: { lt: now } },
        data: { status: "PENDING", leasedByWorkerId: null, leasedAt: null, leaseUntil: null },
      });

      const due = await tx.monitor.findMany({
        where: {
          deletedAt: null,
          pausedAt: null,
          status: { not: "PAUSED" },
          type: { not: "HEARTBEAT" },
          nextCheckAt: { lte: now },
        },
      });

      for (const monitor of due) {
        const open = await tx.checkJob.findFirst({
          where: { monitorId: monitor.id, status: { in: ["PENDING", "LEASED"] } },
        });
        if (open) {
          continue;
        }
        const last = await tx.checkJob.findFirst({
          where: { monitorId: monitor.id },
          orderBy: { sequence: "desc" },
        });
        await tx.checkJob.create({
          data: {
            checkId: randomUUID(),
            monitorId: monitor.id,
            sequence: (last?.sequence ?? monitor.appliedSequence) + 1,
            status: "PENDING",
            scheduledAt: monitor.nextCheckAt,
          },
        });
      }

      const pendingCount = await tx.checkJob.count({ where: { status: "PENDING" } });
      const staleBefore = new Date(now.getTime() - Number(process.env["WORKER_STALE_MS"] ?? WORKER_STALE_MS));
      const liveWorkers = Math.max(
        1,
        await tx.worker.count({ where: { lastHeartbeatAt: { gte: staleBefore } } }),
      );
      const fairShare =
        liveWorkers > 1 && pendingCount > 0 ? Math.max(1, Math.ceil(pendingCount / liveWorkers)) : capacity;
      const take = Math.min(capacity, fairShare);

      const pending = await tx.checkJob.findMany({
        where: { status: "PENDING" },
        include: { monitor: { include: { headers: true } } },
        orderBy: { scheduledAt: "asc" },
        take,
      });

      const jobs = [];
      for (const job of pending) {
        if (job.monitor.deletedAt || job.monitor.pausedAt || job.monitor.type === "HEARTBEAT") {
          await tx.checkJob.update({ where: { id: job.id }, data: { status: "CANCELLED", completedAt: now } });
          continue;
        }
        await tx.checkJob.update({
          where: { id: job.id },
          data: {
            status: "LEASED",
            leasedByWorkerId: workerInstanceId,
            leasedAt: now,
            leaseUntil,
          },
        });
        jobs.push({
          checkId: job.checkId,
          monitorId: job.monitorId,
          sequence: job.sequence,
          type: job.monitor.type,
          target: job.monitor.target,
          timeoutMs: job.monitor.timeoutMs,
          httpMethod: job.monitor.httpMethod,
          headers: job.monitor.headers.map((header) => ({
            name: header.name,
            value: decryptSecret(header.valueEncrypted),
          })),
          expectedStatus: job.monitor.expectedStatus,
          searchText: job.monitor.searchText,
          leaseUntil,
          scheduledAt: job.scheduledAt,
        });
      }
      return jobs;
    });

    return { jobs: leased, leaseTtlMs: leaseTtlMs() };
  }

  async reportCheckResult(input: ReportCheckResultInput) {
    const checkedAt = input.checkedAt instanceof Date ? input.checkedAt : new Date(input.checkedAt);
    const existing = await this.prisma.client.checkResult.findUnique({ where: { checkId: input.checkId } });
    if (existing) {
      const monitor = await this.prisma.client.monitor.findUnique({ where: { id: existing.monitorId } });
      return { disposition: "DUPLICATE" as const, monitorStatus: monitor?.status ?? "UNKNOWN" };
    }

    const job = await this.prisma.client.checkJob.findUnique({
      where: { checkId: input.checkId },
      include: { monitor: { include: { recipients: true } } },
    });
    if (!job) {
      throw new GraphQLError("Check job not found", { extensions: { code: "NOT_FOUND" } });
    }

    const now = new Date();
    const leaseValid = job.status === "LEASED" && job.leaseUntil != null && job.leaseUntil.getTime() >= now.getTime();
    if (leaseValid && job.leasedByWorkerId && job.leasedByWorkerId !== input.workerInstanceId) {
      await this.storeIgnored(job, input, checkedAt, "LEASE_MISMATCH");
      return { disposition: "LEASE_MISMATCH" as const, monitorStatus: job.monitor.status };
    }

    const workersAvailable = await this.hasLiveWorkers();
    const applied = applyCheckResult({
      type: job.monitor.type as MonitorKind,
      status: job.monitor.status as MonitorStatus,
      paused: job.monitor.pausedAt != null || job.monitor.status === "PAUSED",
      workersAvailable,
      consecutiveFailures: job.monitor.consecutiveFailures,
      consecutiveSuccesses: job.monitor.consecutiveSuccesses,
      appliedSequence: job.monitor.appliedSequence,
      sequence: job.sequence,
      success: input.success,
      thresholds: {
        failuresToDown: job.monitor.failuresToDown,
        successesToUp: job.monitor.successesToUp,
      },
    });

    const sslNotAfter = input.sslNotAfter ? new Date(input.sslNotAfter) : null;

    await this.prisma.client.$transaction(async (tx) => {
      await tx.checkResult.create({
        data: {
          checkId: input.checkId,
          jobId: job.id,
          monitorId: job.monitorId,
          sequence: job.sequence,
          success: input.success,
          latencyMs: input.latencyMs ?? null,
          statusCode: input.statusCode ?? null,
          errorCode: input.errorCode ?? null,
          errorMessage: input.errorMessage ?? null,
          sslDaysRemaining: input.sslDaysRemaining ?? null,
          sslFingerprint: input.sslFingerprint ?? null,
          checkedAt,
          applied: applied.applied,
          ignoredReason: applied.ignoredReason,
          workerInstanceId: input.workerInstanceId,
        },
      });
      await tx.checkJob.update({
        where: { id: job.id },
        data: { status: "COMPLETED", completedAt: now },
      });

      if (!applied.applied) {
        return;
      }

      await tx.monitor.update({
        where: { id: job.monitorId },
        data: {
          status: applied.status,
          consecutiveFailures: applied.consecutiveFailures,
          consecutiveSuccesses: applied.consecutiveSuccesses,
          appliedSequence: job.sequence,
          lastCheckedAt: checkedAt,
          lastLatencyMs: input.latencyMs ?? null,
          nextCheckAt: new Date(now.getTime() + job.monitor.intervalSeconds * 1000),
        },
      });

      if (input.sslFingerprint && sslNotAfter && input.sslDaysRemaining != null) {
        await tx.sslObservation.upsert({
          where: {
            monitorId_fingerprint: { monitorId: job.monitorId, fingerprint: input.sslFingerprint },
          },
          update: {
            notAfter: sslNotAfter,
            daysRemaining: input.sslDaysRemaining,
            observedAt: now,
          },
          create: {
            monitorId: job.monitorId,
            fingerprint: input.sslFingerprint,
            notAfter: sslNotAfter,
            daysRemaining: input.sslDaysRemaining,
          },
        });
      }

      if (applied.openIncident) {
        const incident = await tx.incident.create({
          data: {
            monitorId: job.monitorId,
            status: "OPEN",
            cause: input.errorMessage ?? input.errorCode ?? "Kontrola zlyhala",
            startedAt: checkedAt,
          },
        });
        await enqueueOutbox(tx, job.monitor, incident.id, "DOWN", `incident:${incident.id}:opened`, {
          monitorId: job.monitorId,
          monitorName: job.monitor.name,
          cause: incident.cause,
        });
      }

      if (applied.closeIncident) {
        const open = await tx.incident.findFirst({
          where: { monitorId: job.monitorId, status: "OPEN" },
        });
        if (open) {
          const durationMs = checkedAt.getTime() - open.startedAt.getTime();
          await tx.incident.update({
            where: { id: open.id },
            data: { status: "RESOLVED", endedAt: checkedAt, durationMs },
          });
          await enqueueOutbox(tx, job.monitor, open.id, "RECOVERY", `incident:${open.id}:resolved`, {
            monitorId: job.monitorId,
            monitorName: job.monitor.name,
            durationMs,
          });
        }
      }
    });

    if (applied.applied && applied.status !== job.monitor.status) {
      this.pubsub.publish("monitorStatusChanged", {
        monitorStatusChanged: {
          monitorId: job.monitorId,
          status: applied.status,
          lastCheckedAt: checkedAt,
          lastLatencyMs: input.latencyMs ?? null,
        },
      });
    }
    if (applied.openIncident || applied.closeIncident) {
      const incident = await this.prisma.client.incident.findFirst({
        where: { monitorId: job.monitorId },
        orderBy: { updatedAt: "desc" },
      });
      if (incident) {
        this.pubsub.publish("incidentChanged", { incidentChanged: { incident } });
      }
    }

    return {
      disposition: applied.ignoredReason ?? "APPLIED",
      monitorStatus: applied.status,
    };
  }

  async tick(): Promise<void> {
    await this.evaluateHeartbeats();
    await this.markUnknownWithoutWorkers();
  }

  async hasLiveWorkers(): Promise<boolean> {
    const staleMs = Number(process.env["WORKER_STALE_MS"] ?? WORKER_STALE_MS);
    const workers = await this.prisma.client.worker.findMany({ select: { lastHeartbeatAt: true } });
    const now = Date.now();
    return workers.some((worker) => now - worker.lastHeartbeatAt.getTime() <= staleMs);
  }

  private async storeIgnored(
    job: { id: string; checkId: string; monitorId: string; sequence: number },
    input: ReportCheckResultInput,
    checkedAt: Date,
    reason: "LEASE_MISMATCH",
  ) {
    await this.prisma.client.checkResult.create({
      data: {
        checkId: input.checkId,
        jobId: job.id,
        monitorId: job.monitorId,
        sequence: job.sequence,
        success: input.success,
        latencyMs: input.latencyMs ?? null,
        statusCode: input.statusCode ?? null,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ?? null,
        sslDaysRemaining: input.sslDaysRemaining ?? null,
        sslFingerprint: input.sslFingerprint ?? null,
        checkedAt,
        applied: false,
        ignoredReason: reason,
        workerInstanceId: input.workerInstanceId,
      },
    });
  }

  private async evaluateHeartbeats(): Promise<void> {
    const now = new Date();
    const monitors = await this.prisma.client.monitor.findMany({
      where: { deletedAt: null, type: "HEARTBEAT", pausedAt: null, status: { not: "PAUSED" } },
      include: { recipients: true },
    });
    for (const monitor of monitors) {
      const last = monitor.lastHeartbeatAt?.getTime() ?? 0;
      const overdue = now.getTime() - last > monitor.intervalSeconds * 1000;
      if (!overdue) {
        continue;
      }
      const applied = applyCheckResult({
        type: "HEARTBEAT",
        status: monitor.status as MonitorStatus,
        paused: false,
        workersAvailable: true,
        consecutiveFailures: monitor.consecutiveFailures,
        consecutiveSuccesses: monitor.consecutiveSuccesses,
        appliedSequence: monitor.appliedSequence,
        sequence: monitor.appliedSequence + 1,
        success: false,
        thresholds: { failuresToDown: monitor.failuresToDown, successesToUp: monitor.successesToUp },
      });
      if (!applied.applied) {
        continue;
      }
      await this.prisma.client.monitor.update({
        where: { id: monitor.id },
        data: {
          status: applied.status,
          consecutiveFailures: applied.consecutiveFailures,
          consecutiveSuccesses: applied.consecutiveSuccesses,
          appliedSequence: monitor.appliedSequence + 1,
          lastCheckedAt: now,
          nextCheckAt: new Date(now.getTime() + monitor.intervalSeconds * 1000),
        },
      });
      if (applied.openIncident) {
        const incident = await this.prisma.client.incident.create({
          data: {
            monitorId: monitor.id,
            status: "OPEN",
            cause: "Heartbeat vypršal",
            startedAt: now,
          },
        });
        await enqueueOutbox(this.prisma.client, monitor, incident.id, "DOWN", `incident:${incident.id}:opened`, {
          monitorId: monitor.id,
          monitorName: monitor.name,
          cause: incident.cause,
        });
      }
      if (applied.status !== monitor.status) {
        this.pubsub.publish("monitorStatusChanged", {
          monitorStatusChanged: {
            monitorId: monitor.id,
            status: applied.status,
            lastCheckedAt: now,
            lastLatencyMs: null,
          },
        });
      }
    }
  }

  private async markUnknownWithoutWorkers(): Promise<void> {
    if (await this.hasLiveWorkers()) {
      return;
    }
    const monitors = await this.prisma.client.monitor.findMany({
      where: {
        deletedAt: null,
        type: { not: "HEARTBEAT" },
        pausedAt: null,
        status: { notIn: ["PAUSED", "UNKNOWN"] },
      },
    });
    for (const monitor of monitors) {
      await this.prisma.client.monitor.update({
        where: { id: monitor.id },
        data: { status: "UNKNOWN" },
      });
      this.pubsub.publish("monitorStatusChanged", {
        monitorStatusChanged: {
          monitorId: monitor.id,
          status: "UNKNOWN",
          lastCheckedAt: monitor.lastCheckedAt,
          lastLatencyMs: monitor.lastLatencyMs,
        },
      });
    }
  }
}

function leaseTtlMs(): number {
  return Number(process.env["LEASE_TTL_MS"] ?? DEFAULT_LEASE_TTL_MS);
}

async function enqueueOutbox(
  tx: Prisma.TransactionClient | PrismaService["client"],
  monitor: Monitor & { recipients: Array<{ email: string }> },
  incidentId: string,
  type: "DOWN" | "RECOVERY",
  idempotencyKey: string,
  payload: Record<string, unknown>,
) {
  const recipients = monitor.recipients.map((item) => item.email);
  if (recipients.length === 0) {
    return;
  }
  await tx.notificationOutbox.create({
    data: {
      idempotencyKey,
      type,
      monitorId: monitor.id,
      incidentId,
      payloadJson: JSON.stringify({ ...payload, recipients }),
    },
  });
}
