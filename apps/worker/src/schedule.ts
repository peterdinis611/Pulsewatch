import {
  WORKER_HEARTBEAT_INTERVAL_MS,
  WORKER_LEASE_BUSY_MS,
  WORKER_LEASE_IDLE_MS,
} from "@pulsewatch/shared";

export interface WorkerScheduleInput {
  now: number;
  lastHeartbeatAt: number;
  lastLeaseAt: number;
  inFlight: number;
  leasedJobs: number;
}

export function heartbeatIntervalMs(): number {
  return positiveMs(process.env["WORKER_HEARTBEAT_MS"], WORKER_HEARTBEAT_INTERVAL_MS);
}

export function leaseIdleMs(): number {
  return positiveMs(process.env["WORKER_LEASE_IDLE_MS"], WORKER_LEASE_IDLE_MS);
}

export function leaseBusyMs(): number {
  return positiveMs(process.env["WORKER_LEASE_BUSY_MS"], WORKER_LEASE_BUSY_MS);
}

export function shouldHeartbeat(now: number, lastHeartbeatAt: number): boolean {
  return lastHeartbeatAt === 0 || now - lastHeartbeatAt >= heartbeatIntervalMs();
}

export function shouldLease(input: WorkerScheduleInput): boolean {
  if (input.lastLeaseAt === 0) {
    return true;
  }
  const interval = input.inFlight > 0 || input.leasedJobs > 0 ? leaseBusyMs() : leaseIdleMs();
  return input.now - input.lastLeaseAt >= interval;
}

export function nextPollDelayMs(input: WorkerScheduleInput): number {
  const heartbeatDueIn =
    input.lastHeartbeatAt === 0 ? 0 : Math.max(0, heartbeatIntervalMs() - (input.now - input.lastHeartbeatAt));
  const leaseInterval = input.inFlight > 0 || input.leasedJobs > 0 ? leaseBusyMs() : leaseIdleMs();
  const leaseDueIn = input.lastLeaseAt === 0 ? 0 : Math.max(0, leaseInterval - (input.now - input.lastLeaseAt));
  return Math.max(250, Math.min(heartbeatDueIn || heartbeatIntervalMs(), leaseDueIn || leaseInterval));
}

function positiveMs(raw: string | undefined, fallback: number): number {
  const value = Number(raw ?? fallback);
  return Number.isFinite(value) && value >= 250 ? value : fallback;
}
