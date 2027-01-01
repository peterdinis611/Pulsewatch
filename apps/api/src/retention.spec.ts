import { percentile, availabilityRatio, clampSlaDays } from "./sla";
import { dayFullyExpired, retentionCutoff, utcDay } from "./retention";

describe("retention and sla math", () => {
  it("keeps 90 days of raw checks", () => {
    const now = new Date("2027-04-01T12:00:00.000Z");
    expect(retentionCutoff(now).toISOString()).toBe("2027-01-01T12:00:00.000Z");
  });

  it("aggregates a UTC day only after the whole day is older than the cutoff", () => {
    const cutoff = new Date("2027-01-02T10:00:00.000Z");
    expect(dayFullyExpired(new Date("2027-01-01T23:00:00.000Z"), cutoff)).toBe(true);
    expect(dayFullyExpired(new Date("2027-01-02T01:00:00.000Z"), cutoff)).toBe(false);
    expect(utcDay(new Date("2027-01-02T23:15:00.000Z")).toISOString()).toBe("2027-01-02T00:00:00.000Z");
  });

  it("computes nearest-rank percentiles and clamps the SLA window", () => {
    expect(percentile([10, 20, 30, 40], 50)).toBe(20);
    expect(percentile([10, 20, 30, 40], 95)).toBe(40);
    expect(percentile([], 50)).toBeNull();
    expect(availabilityRatio(0, 0)).toBe(1);
    expect(availabilityRatio(100, 3)).toBe(0.97);
    expect(clampSlaDays(undefined)).toBe(30);
    expect(clampSlaDays(120)).toBe(90);
    expect(clampSlaDays(0)).toBe(1);
  });
});
