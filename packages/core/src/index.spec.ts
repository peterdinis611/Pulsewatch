import {
  applyCheckResult,
  nextFailureCount,
  nextSuccessCount,
  shouldMarkDown,
  shouldMarkUp,
} from "./index";

describe("core thresholds", () => {
  it("marks DOWN after three consecutive failures", () => {
    let failures = 0;
    failures = nextFailureCount(failures, false);
    failures = nextFailureCount(failures, false);
    expect(shouldMarkDown(failures)).toBe(false);
    failures = nextFailureCount(failures, false);
    expect(shouldMarkDown(failures)).toBe(true);
  });

  it("marks UP after two consecutive successes", () => {
    let successes = 0;
    successes = nextSuccessCount(successes, true);
    expect(shouldMarkUp(successes)).toBe(false);
    successes = nextSuccessCount(successes, true);
    expect(shouldMarkUp(successes)).toBe(true);
  });
});

describe("applyCheckResult", () => {
  const base = {
    type: "HTTP" as const,
    status: "UP" as const,
    paused: false,
    workersAvailable: true,
    consecutiveFailures: 0,
    consecutiveSuccesses: 2,
    appliedSequence: 4,
    sequence: 5,
    success: false,
  };

  it("opens DOWN after the failure threshold", () => {
    const first = applyCheckResult({ ...base, consecutiveFailures: 2, consecutiveSuccesses: 0 });
    expect(first.status).toBe("DOWN");
    expect(first.openIncident).toBe(true);
  });

  it("keeps PAUSED and ignores transitions", () => {
    const result = applyCheckResult({ ...base, paused: true, status: "PAUSED", success: false });
    expect(result.status).toBe("PAUSED");
    expect(result.ignoredReason).toBe("PAUSED");
    expect(result.openIncident).toBe(false);
  });

  it("marks UNKNOWN when no worker is alive", () => {
    const result = applyCheckResult({ ...base, workersAvailable: false, success: true });
    expect(result.status).toBe("UNKNOWN");
    expect(result.openIncident).toBe(false);
  });

  it("ignores stale sequences", () => {
    const result = applyCheckResult({ ...base, sequence: 4 });
    expect(result.applied).toBe(false);
    expect(result.ignoredReason).toBe("STALE");
  });

  it("closes an open outage after recovering from UNKNOWN", () => {
    const result = applyCheckResult({
      ...base,
      status: "UNKNOWN",
      success: true,
      consecutiveFailures: 3,
      consecutiveSuccesses: 1,
    });
    expect(result.status).toBe("UP");
    expect(result.closeIncident).toBe(true);
  });
});
