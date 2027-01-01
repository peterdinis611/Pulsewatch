export const RETENTION_DAYS = 90;

export function retentionCutoff(now = new Date()): Date {
  return new Date(now.getTime() - RETENTION_DAYS * 86_400_000);
}

export function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function nextUtcDay(day: Date): Date {
  return new Date(day.getTime() + 86_400_000);
}

export function dayFullyExpired(day: Date, cutoff: Date): boolean {
  return nextUtcDay(utcDay(day)).getTime() <= cutoff.getTime();
}
