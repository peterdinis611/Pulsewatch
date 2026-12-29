export type AvailabilityWindow = "HOURS_24" | "DAYS_7" | "DAYS_30";

export function windowStart(window: AvailabilityWindow, now = new Date()): Date {
  const ms =
    window === "HOURS_24"
      ? 24 * 60 * 60 * 1000
      : window === "DAYS_7"
        ? 7 * 24 * 60 * 60 * 1000
        : 30 * 24 * 60 * 60 * 1000;
  return new Date(now.getTime() - ms);
}
