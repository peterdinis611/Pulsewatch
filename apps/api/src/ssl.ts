export function daysUntil(notAfter: Date, now = new Date()): number {
  const days = (notAfter.getTime() - now.getTime()) / 86_400_000;
  return days >= 0 ? Math.ceil(days) : Math.floor(days);
}

export function sslTone(daysRemaining: number): "expired" | "critical" | "soon" | "ok" {
  if (daysRemaining < 0) {
    return "expired";
  }
  if (daysRemaining < 14) {
    return "critical";
  }
  if (daysRemaining < 30) {
    return "soon";
  }
  return "ok";
}
