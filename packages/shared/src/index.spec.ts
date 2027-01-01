import {
  DEFAULT_FAILURES_TO_DOWN,
  DEFAULT_INTERVAL_SECONDS,
  DEFAULT_LEASE_TTL_MS,
  DEFAULT_SUCCESSES_TO_UP,
  DEFAULT_TIMEOUT_MS,
  LOG_SUMMARY_MS,
  UI_REFETCH_MS,
  WORKER_HEARTBEAT_INTERVAL_MS,
  WORKER_LEASE_BUSY_MS,
  WORKER_LEASE_IDLE_MS,
  WORKER_STALE_MS,
  isGraphqlErrorCode,
} from "./index";

describe("shared constants", () => {
  it("uses the specified monitor defaults", () => {
    expect(DEFAULT_INTERVAL_SECONDS).toBe(60);
    expect(DEFAULT_TIMEOUT_MS).toBe(10_000);
    expect(DEFAULT_FAILURES_TO_DOWN).toBe(3);
    expect(DEFAULT_SUCCESSES_TO_UP).toBe(2);
  });

  it("keeps worker chatter, UI polling and request summaries on a one-minute cadence", () => {
    expect(WORKER_HEARTBEAT_INTERVAL_MS).toBe(60_000);
    expect(WORKER_LEASE_IDLE_MS).toBe(60_000);
    expect(WORKER_LEASE_BUSY_MS).toBe(60_000);
    expect(DEFAULT_LEASE_TTL_MS).toBe(90_000);
    expect(WORKER_STALE_MS).toBe(180_000);
    expect(UI_REFETCH_MS).toBe(60_000);
    expect(LOG_SUMMARY_MS).toBe(60_000);
  });

  it("recognises GraphQL error codes used instead of gRPC statuses", () => {
    expect(isGraphqlErrorCode("UNAUTHENTICATED")).toBe(true);
    expect(isGraphqlErrorCode("NOT_A_CODE")).toBe(false);
  });
});
