import {
  DEFAULT_FAILURES_TO_DOWN,
  DEFAULT_SUCCESSES_TO_UP,
} from "@pulsewatch/shared";

export type MonitorStatus = "UP" | "DOWN" | "PAUSED" | "UNKNOWN";
export type MonitorKind = "HTTP" | "TCP" | "PING" | "SSL" | "HEARTBEAT";
export type IgnoredReason = "DUPLICATE" | "STALE" | "PAUSED" | "LEASE_MISMATCH";

export interface MonitorThresholds {
  failuresToDown: number;
  successesToUp: number;
}

export const DEFAULT_THRESHOLDS: MonitorThresholds = {
  failuresToDown: DEFAULT_FAILURES_TO_DOWN,
  successesToUp: DEFAULT_SUCCESSES_TO_UP,
};

export function nextFailureCount(
  consecutiveFailures: number,
  success: boolean,
): number {
  return success ? 0 : consecutiveFailures + 1;
}

export function nextSuccessCount(
  consecutiveSuccesses: number,
  success: boolean,
): number {
  return success ? consecutiveSuccesses + 1 : 0;
}

export function shouldMarkDown(
  consecutiveFailures: number,
  thresholds: MonitorThresholds = DEFAULT_THRESHOLDS,
): boolean {
  return consecutiveFailures >= thresholds.failuresToDown;
}

export function shouldMarkUp(
  consecutiveSuccesses: number,
  thresholds: MonitorThresholds = DEFAULT_THRESHOLDS,
): boolean {
  return consecutiveSuccesses >= thresholds.successesToUp;
}

export interface ApplyCheckInput {
  type: MonitorKind;
  status: MonitorStatus;
  paused: boolean;
  workersAvailable: boolean;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  appliedSequence: number;
  sequence: number;
  success: boolean;
  thresholds?: MonitorThresholds;
}

export interface ApplyCheckOutput {
  status: MonitorStatus;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  applied: boolean;
  ignoredReason: IgnoredReason | null;
  openIncident: boolean;
  closeIncident: boolean;
}

export function applyCheckResult(input: ApplyCheckInput): ApplyCheckOutput {
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  if (input.sequence <= input.appliedSequence) {
    return unchanged(input, "STALE");
  }
  if (input.paused || input.status === "PAUSED") {
    return {
      ...unchanged(input, "PAUSED"),
      consecutiveFailures: nextFailureCount(input.consecutiveFailures, input.success),
      consecutiveSuccesses: nextSuccessCount(input.consecutiveSuccesses, input.success),
    };
  }

  const consecutiveFailures = nextFailureCount(input.consecutiveFailures, input.success);
  const consecutiveSuccesses = nextSuccessCount(input.consecutiveSuccesses, input.success);

  if (!input.workersAvailable && input.type !== "HEARTBEAT") {
    return {
      status: "UNKNOWN",
      consecutiveFailures,
      consecutiveSuccesses,
      applied: true,
      ignoredReason: null,
      openIncident: false,
      closeIncident: false,
    };
  }

  let status: MonitorStatus = input.status;
  if (!input.success && shouldMarkDown(consecutiveFailures, thresholds)) {
    status = "DOWN";
  } else if (input.success && shouldMarkUp(consecutiveSuccesses, thresholds)) {
    status = "UP";
  } else if (status === "UNKNOWN" && input.success && !shouldMarkUp(consecutiveSuccesses, thresholds)) {
    status = "UNKNOWN";
  }

  return {
    status,
    consecutiveFailures,
    consecutiveSuccesses,
    applied: true,
    ignoredReason: null,
    openIncident: status === "DOWN" && input.status !== "DOWN",
    closeIncident: status === "UP" && (input.status === "DOWN" || input.status === "UNKNOWN"),
  };
}

function unchanged(input: ApplyCheckInput, ignoredReason: IgnoredReason): ApplyCheckOutput {
  return {
    status: input.status,
    consecutiveFailures: input.consecutiveFailures,
    consecutiveSuccesses: input.consecutiveSuccesses,
    applied: false,
    ignoredReason,
    openIncident: false,
    closeIncident: false,
  };
}
