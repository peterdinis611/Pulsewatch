import { nextPollDelayMs, shouldHeartbeat, shouldLease } from "./schedule";

describe("worker poll schedule", () => {
  const originalHeartbeat = process.env["WORKER_HEARTBEAT_MS"];
  const originalIdle = process.env["WORKER_LEASE_IDLE_MS"];
  const originalBusy = process.env["WORKER_LEASE_BUSY_MS"];

  beforeEach(() => {
    process.env["WORKER_HEARTBEAT_MS"] = "10000";
    process.env["WORKER_LEASE_IDLE_MS"] = "5000";
    process.env["WORKER_LEASE_BUSY_MS"] = "1000";
  });

  afterAll(() => {
    restore("WORKER_HEARTBEAT_MS", originalHeartbeat);
    restore("WORKER_LEASE_IDLE_MS", originalIdle);
    restore("WORKER_LEASE_BUSY_MS", originalBusy);
  });

  it("heartbeats immediately and then only after the heartbeat interval", () => {
    expect(shouldHeartbeat(1_000, 0)).toBe(true);
    expect(shouldHeartbeat(6_000, 1_000)).toBe(false);
    expect(shouldHeartbeat(11_000, 1_000)).toBe(true);
  });

  it("leases every five seconds while idle", () => {
    expect(
      shouldLease({ now: 4_000, lastHeartbeatAt: 1_000, lastLeaseAt: 1_000, inFlight: 0, leasedJobs: 0 }),
    ).toBe(false);
    expect(
      shouldLease({ now: 6_000, lastHeartbeatAt: 1_000, lastLeaseAt: 1_000, inFlight: 0, leasedJobs: 0 }),
    ).toBe(true);
  });

  it("leases every second while work is in flight", () => {
    expect(
      shouldLease({ now: 1_500, lastHeartbeatAt: 1_000, lastLeaseAt: 1_000, inFlight: 1, leasedJobs: 0 }),
    ).toBe(false);
    expect(
      shouldLease({ now: 2_000, lastHeartbeatAt: 1_000, lastLeaseAt: 1_000, inFlight: 1, leasedJobs: 0 }),
    ).toBe(true);
  });

  it("waits for the sooner of the next heartbeat or idle lease", () => {
    expect(
      nextPollDelayMs({ now: 2_000, lastHeartbeatAt: 1_000, lastLeaseAt: 1_000, inFlight: 0, leasedJobs: 0 }),
    ).toBe(4_000);
  });
});

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
