import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { applyCheckResult, type MonitorKind, type MonitorStatus } from "@pulsewatch/core";
import type { Monitor, Prisma } from "@pulsewatch/db";
import { DEFAULT_LEASE_TTL_MS, WORKER_STALE_MS } from "@pulsewatch/shared";
import { GraphQLError } from "graphql";
import { decryptSecret } from "./crypto";
import { activeMaintenance } from "./ops-policy";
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
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PubSub) private readonly pubsub: PubSub,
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

      const maintenance = await activeMaintenance(this.prisma, job.monitorId, now);
      const alreadyOpen = await tx.incident.findFirst({
        where: { monitorId: job.monitorId, status: "OPEN" },
      });
      if (applied.openIncident && maintenance) {
        await tx.monitor.update({ where: { id: job.monitorId }, data: { incidentHold: true } });
      }
      if (applied.openIncident && !maintenance && alreadyOpen) {
        await tx.monitor.update({ where: { id: job.monitorId }, data: { incidentHold: false } });
      }
      if (applied.openIncident && !maintenance && !alreadyOpen) {
        const incident = await tx.incident.create({
          data: {
            monitorId: job.monitorId,
            status: "OPEN",
            cause: input.errorMessage ?? input.errorCode ?? "Kontrola zlyhala",
            startedAt: checkedAt,
          },
        });
        await tx.monitor.update({ where: { id: job.monitorId }, data: { incidentHold: false } });
        await enqueueOutbox(tx, job.monitor, incident.id, "DOWN", `incident:${incident.id}:opened`, {
          monitorId: job.monitorId,
          monitorName: job.monitor.name,
          cause: incident.cause,
        });
      }

      if (applied.closeIncident) {
        await tx.monitor.update({ where: { id: job.monitorId }, data: { incidentHold: false } });
        const openIncidents = await tx.incident.findMany({
          where: { monitorId: job.monitorId, status: "OPEN" },
        });
        for (const open of openIncidents) {
          const durationMs = checkedAt.getTime() - open.startedAt.getTime();
          await tx.incident.update({
            where: { id: open.id },
            data: { status: "RESOLVED", endedAt: checkedAt, durationMs },
          });
        }
        const primary = openIncidents[0];
        if (primary && !maintenance) {
          const durationMs = checkedAt.getTime() - primary.startedAt.getTime();
          await enqueueOutbox(tx, job.monitor, primary.id, "RECOVERY", `incident:${primary.id}:resolved`, {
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
    await this.openDeferredIncidents();
    await this.sendReminders();
  }

  async ingestHeartbeat(token: string): Promise<{ ok: true; status: string } | null> {
    const monitor = await this.prisma.client.monitor.findFirst({
      where: { heartbeatToken: token, deletedAt: null, type: "HEARTBEAT" },
      include: { recipients: true },
    });
    if (!monitor) {
      return null;
    }
    if (monitor.pausedAt || monitor.status === "PAUSED") {
      await this.prisma.client.monitor.update({
        where: { id: monitor.id },
        data: { lastHeartbeatAt: new Date() },
      });
      return { ok: true, status: "PAUSED" };
    }
    const now = new Date();
    const applied = applyCheckResult({
      type: "HEARTBEAT",
      status: monitor.status as MonitorStatus,
      paused: false,
      workersAvailable: true,
      consecutiveFailures: monitor.consecutiveFailures,
      consecutiveSuccesses: monitor.consecutiveSuccesses,
      appliedSequence: monitor.appliedSequence,
      sequence: monitor.appliedSequence + 1,
      success: true,
      thresholds: { failuresToDown: monitor.failuresToDown, successesToUp: monitor.successesToUp },
    });
    await this.prisma.client.monitor.update({
      where: { id: monitor.id },
      data: {
        lastHeartbeatAt: now,
        status: applied.applied ? applied.status : monitor.status,
        consecutiveFailures: applied.applied ? applied.consecutiveFailures : monitor.consecutiveFailures,
        consecutiveSuccesses: applied.applied ? applied.consecutiveSuccesses : monitor.consecutiveSuccesses,
        appliedSequence: applied.applied ? monitor.appliedSequence + 1 : monitor.appliedSequence,
        lastCheckedAt: now,
        nextCheckAt: new Date(now.getTime() + monitor.intervalSeconds * 1000),
      },
    });
    if (applied.applied && (applied.closeIncident || applied.status === "UP")) {
      await this.prisma.client.monitor.update({
        where: { id: monitor.id },
        data: { incidentHold: false },
      });
    }
    if (applied.applied && (applied.closeIncident || applied.status === "UP")) {
      const openIncidents = await this.prisma.client.incident.findMany({
        where: { monitorId: monitor.id, status: "OPEN" },
      });
      for (const open of openIncidents) {
        const durationMs = now.getTime() - open.startedAt.getTime();
        await this.prisma.client.incident.update({
          where: { id: open.id },
          data: { status: "RESOLVED", endedAt: now, durationMs },
        });
        this.pubsub.publish("incidentChanged", {
          incidentChanged: { incident: { ...open, status: "RESOLVED", endedAt: now, durationMs } },
        });
      }
      const primary = openIncidents[0];
      if (primary && !(await activeMaintenance(this.prisma, monitor.id, now))) {
        const durationMs = now.getTime() - primary.startedAt.getTime();
        await enqueueOutbox(this.prisma.client, monitor, primary.id, "RECOVERY", `incident:${primary.id}:resolved`, {
          monitorId: monitor.id,
          monitorName: monitor.name,
          durationMs,
        });
      }
    }
    if (applied.applied && applied.status !== monitor.status) {
      this.pubsub.publish("monitorStatusChanged", {
        monitorStatusChanged: {
          monitorId: monitor.id,
          status: applied.status,
          lastCheckedAt: now,
          lastLatencyMs: null,
        },
      });
    }
    return { ok: true, status: applied.applied ? applied.status : monitor.status };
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
      if (applied.openIncident && (await activeMaintenance(this.prisma, monitor.id, now))) {
        await this.prisma.client.monitor.update({
          where: { id: monitor.id },
          data: { incidentHold: true },
        });
      } else if (applied.openIncident) {
        const alreadyOpen = await this.prisma.client.incident.findFirst({
          where: { monitorId: monitor.id, status: "OPEN" },
        });
        if (alreadyOpen) {
          await this.prisma.client.monitor.update({
            where: { id: monitor.id },
            data: { incidentHold: false },
          });
        } else {
          const incident = await this.prisma.client.incident.create({
            data: {
              monitorId: monitor.id,
              status: "OPEN",
              cause: "Heartbeat vypršal",
              startedAt: now,
            },
          });
          await this.prisma.client.monitor.update({
            where: { id: monitor.id },
            data: { incidentHold: false },
          });
          await enqueueOutbox(this.prisma.client, monitor, incident.id, "DOWN", `incident:${incident.id}:opened`, {
            monitorId: monitor.id,
            monitorName: monitor.name,
            cause: incident.cause,
          });
        }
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

  private async openDeferredIncidents(): Promise<void> {
    const now = new Date();
    const monitors = await this.prisma.client.monitor.findMany({
      where: { deletedAt: null, pausedAt: null, status: "DOWN", incidentHold: true },
      include: { recipients: true },
    });
    for (const monitor of monitors) {
      if (await activeMaintenance(this.prisma, monitor.id, now)) {
        continue;
      }
      const open = await this.prisma.client.incident.findFirst({
        where: { monitorId: monitor.id, status: "OPEN" },
      });
      if (open) {
        await this.prisma.client.monitor.update({ where: { id: monitor.id }, data: { incidentHold: false } });
        continue;
      }
      const incident = await this.prisma.client.incident.create({
        data: {
          monitorId: monitor.id,
          status: "OPEN",
          cause: "Výpadok pokračuje po údržbe",
          startedAt: now,
        },
      });
      await this.prisma.client.monitor.update({ where: { id: monitor.id }, data: { incidentHold: false } });
      await enqueueOutbox(this.prisma.client, monitor, incident.id, "DOWN", `incident:${incident.id}:opened`, {
        monitorId: monitor.id,
        monitorName: monitor.name,
        cause: incident.cause,
      });
    }
  }

  private async sendReminders(): Promise<void> {
    const now = new Date();
    const open = await this.prisma.client.incident.findMany({
      where: { status: "OPEN", acknowledgedAt: null, monitor: { deletedAt: null, pausedAt: null } },
      include: { monitor: { include: { recipients: true } } },
    });
    for (const incident of open) {
      const interval = incident.monitor.reminderIntervalSeconds;
      if (!interval || interval < 60) {
        continue;
      }
      if (await activeMaintenance(this.prisma, incident.monitorId, now)) {
        continue;
      }
      const last = incident.lastReminderAt ?? incident.startedAt;
      if (now.getTime() - last.getTime() < interval * 1000) {
        continue;
      }
      const bucket = Math.floor(now.getTime() / (interval * 1000));
      try {
        await enqueueOutbox(
          this.prisma.client,
          incident.monitor,
          incident.id,
          "REMINDER",
          `incident:${incident.id}:reminder:${bucket}`,
          {
            monitorId: incident.monitorId,
            monitorName: incident.monitor.name,
            cause: incident.cause,
          },
        );
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
        if (code !== "P2002") {
          throw error;
        }
      }
      await this.prisma.client.incident.update({
        where: { id: incident.id },
        data: { lastReminderAt: now },
      });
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
  type: "DOWN" | "RECOVERY" | "REMINDER",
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
