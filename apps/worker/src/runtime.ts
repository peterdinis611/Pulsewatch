import { hostname } from "node:os";
import { internalGraphql } from "./api";
import { executeJob, type LeasedJob } from "./checks";
import { logger } from "./logger";
import { WORKER_STALE_MS } from "@pulsewatch/shared";
import { nextPollDelayMs, shouldHeartbeat, shouldLease } from "./schedule";

const HEARTBEAT = `
  mutation Heartbeat($input: WorkerHeartbeatInput!) {
    workerHeartbeat(input: $input) { accepted serverTime }
  }
`;

const LEASE = `
  mutation Lease($input: LeaseJobsInput!) {
    leaseJobs(input: $input) {
      leaseTtlMs
      jobs {
        checkId monitorId sequence type target timeoutMs httpMethod expectedStatus searchText
        headers { name value }
      }
    }
  }
`;

const REPORT = `
  mutation Report($input: ReportCheckResultInput!) {
    reportCheckResult(input: $input) { disposition monitorStatus }
  }
`;

export class WorkerRuntime {
  private running = false;
  private inFlight = 0;
  private lastContact = 0;
  private lastHeartbeatAt = 0;
  private lastLeaseAt = 0;
  private lastLeasedJobs = 0;
  private timer: NodeJS.Timeout | undefined;
  private wake: (() => void) | undefined;
  private wakeRequested = false;

  constructor(
    readonly instanceId = process.env["WORKER_INSTANCE_ID"] ?? "worker-1",
    readonly maxConcurrent = Number(process.env["WORKER_MAX_CONCURRENT"] ?? 4),
  ) {}

  get ready(): boolean {
    return this.lastContact > 0 && Date.now() - this.lastContact < WORKER_STALE_MS;
  }

  start(): void {
    this.running = true;
    const loop = () => {
      void this.tick().finally(() => {
        if (!this.running) {
          return;
        }
        const delay = this.wakeRequested
          ? 0
          : nextPollDelayMs({
              now: Date.now(),
              lastHeartbeatAt: this.lastHeartbeatAt,
              lastLeaseAt: this.lastLeaseAt,
              inFlight: this.inFlight,
              leasedJobs: this.lastLeasedJobs,
            });
        this.wakeRequested = false;
        this.timer = setTimeout(loop, delay);
        this.wake = () => {
          if (this.timer) {
            clearTimeout(this.timer);
          }
          this.wake = undefined;
          loop();
        };
      });
    };
    loop();
  }

  requestWake(): void {
    this.wakeRequested = true;
    this.lastLeaseAt = 0;
    this.wake?.();
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.wake = undefined;
    const started = Date.now();
    while (this.inFlight > 0 && Date.now() - started < 15_000) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  private async tick(): Promise<void> {
    try {
      const now = Date.now();
      if (shouldHeartbeat(now, this.lastHeartbeatAt)) {
        await this.sendHeartbeat();
      }
      const capacity = Math.max(0, this.maxConcurrent - this.inFlight);
      if (
        !this.running ||
        capacity === 0 ||
        !shouldLease({
          now: Date.now(),
          lastHeartbeatAt: this.lastHeartbeatAt,
          lastLeaseAt: this.lastLeaseAt,
          inFlight: this.inFlight,
          leasedJobs: this.lastLeasedJobs,
        })
      ) {
        return;
      }
      const leased = await internalGraphql<{ leaseJobs: { jobs: LeasedJob[] } }>(LEASE, {
        input: { workerInstanceId: this.instanceId, capacity },
      });
      this.lastContact = Date.now();
      this.lastLeaseAt = this.lastContact;
      this.lastLeasedJobs = leased.leaseJobs.jobs.length;
      for (const job of leased.leaseJobs.jobs) {
        this.inFlight += 1;
        void this.runJob(job);
      }
    } catch (error) {
      logger.error({ err: error, instanceId: this.instanceId }, "worker tick failed");
    }
  }

  private async sendHeartbeat(): Promise<void> {
    await internalGraphql(HEARTBEAT, {
      input: {
        workerInstanceId: this.instanceId,
        hostname: hostname(),
        version: process.env["WORKER_VERSION"] ?? "0.0.0",
        maxConcurrent: this.maxConcurrent,
        inFlight: this.inFlight,
      },
    });
    this.lastContact = Date.now();
    this.lastHeartbeatAt = this.lastContact;
  }

  private async runJob(job: LeasedJob): Promise<void> {
    try {
      const outcome = await executeJob(job);
      await internalGraphql(REPORT, {
        input: {
          checkId: job.checkId,
          workerInstanceId: this.instanceId,
          success: outcome.success,
          latencyMs: outcome.latencyMs,
          statusCode: outcome.statusCode,
          errorCode: outcome.errorCode,
          errorMessage: outcome.errorMessage,
          sslDaysRemaining: outcome.sslDaysRemaining,
          sslFingerprint: outcome.sslFingerprint,
          sslNotAfter: outcome.sslNotAfter,
          checkedAt: outcome.checkedAt,
        },
      });
      this.lastContact = Date.now();
    } catch (error) {
      logger.error({ err: error, checkId: job.checkId }, "job failed");
    } finally {
      this.inFlight = Math.max(0, this.inFlight - 1);
      this.wake?.();
    }
  }
}

export const runtime = new WorkerRuntime();
