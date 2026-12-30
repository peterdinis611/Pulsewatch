import type { PrismaService } from "./prisma.service";

const ZONE = "Europe/Bratislava";

export function parseHm(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) {
    return null;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isQuietNow(
  workspace: { quietHoursEnabled: boolean; quietHoursStart: string; quietHoursEnd: string },
  now = new Date(),
): boolean {
  if (!workspace.quietHoursEnabled) {
    return false;
  }
  const start = parseHm(workspace.quietHoursStart);
  const end = parseHm(workspace.quietHoursEnd);
  if (start == null || end == null) {
    return false;
  }
  const current = minutesInZone(now);
  if (start === end) {
    return true;
  }
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export function quietEndsAt(
  workspace: { quietHoursStart: string; quietHoursEnd: string },
  now = new Date(),
): Date {
  const end = parseHm(workspace.quietHoursEnd) ?? 7 * 60;
  const current = minutesInZone(now);
  const delta = current < end ? end - current : 24 * 60 - current + end;
  return new Date(now.getTime() + delta * 60_000);
}

export async function activeMaintenance(
  prisma: PrismaService,
  monitorId: string | null,
  now = new Date(),
): Promise<boolean> {
  const window = await prisma.client.maintenanceWindow.findFirst({
    where: {
      startsAt: { lte: now },
      endsAt: { gt: now },
      OR: [{ monitorId: null }, ...(monitorId ? [{ monitorId }] : [])],
    },
    select: { id: true },
  });
  return window != null;
}

function minutesInZone(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}
