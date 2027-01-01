import type { MonitorStatus } from "@pulsewatch/core";
import { activeMaintenance } from "./ops-policy";
import type { PrismaService } from "./prisma.service";

export interface PublicStatusPayload {
  companyName: string;
  headline: string;
  message: string;
  logoUrl: string | null;
  updatedAt: Date;
  overall: MonitorStatus;
  monitors: Array<{
    name: string;
    status: MonitorStatus;
    lastCheckedAt: Date | null;
    maintenance: boolean;
  }>;
}

export async function loadPublicStatus(prisma: PrismaService): Promise<PublicStatusPayload | null> {
  const workspace = await prisma.client.workspace.findUnique({ where: { id: "default" } });
  if (!workspace?.publicStatusEnabled) {
    return null;
  }
  const now = new Date();
  const monitors = await prisma.client.monitor.findMany({
    where: { deletedAt: null, showOnStatusPage: true },
    orderBy: { name: "asc" },
  });
  const rows = await Promise.all(
    monitors.map(async (monitor) => ({
      name: monitor.name,
      status: monitor.status,
      lastCheckedAt: monitor.lastCheckedAt,
      maintenance: await activeMaintenance(prisma, monitor.id, now),
    })),
  );
  const companyName = workspace.companyName || "Pulsewatch";
  return {
    companyName,
    headline: workspace.publicHeadline.trim(),
    message: workspace.publicMessage.trim(),
    logoUrl: workspace.publicLogo && workspace.publicLogo.length > 0 ? "/public/logo" : null,
    updatedAt: now,
    overall: overallStatus(rows.map((row) => (row.maintenance ? "PAUSED" : row.status))),
    monitors: rows,
  };
}

export function overallStatus(statuses: MonitorStatus[]): MonitorStatus {
  if (statuses.some((status) => status === "DOWN")) {
    return "DOWN";
  }
  if (statuses.length === 0 || statuses.every((status) => status === "PAUSED")) {
    return statuses.length === 0 ? "UNKNOWN" : "PAUSED";
  }
  if (statuses.some((status) => status === "UNKNOWN")) {
    return "UNKNOWN";
  }
  return "UP";
}

export function statusBadgeSvg(status: PublicStatusPayload | null): string {
  const overall = status?.overall ?? "UNKNOWN";
  const label =
    status == null
      ? "stav skrytý"
      : overall === "UP"
        ? "všetko beží"
        : overall === "DOWN"
          ? "výpadok"
          : overall === "PAUSED"
            ? "údržba"
            : "overuje sa";
  const fill =
    overall === "UP" ? "#1f8a4c" : overall === "DOWN" ? "#c2412d" : overall === "PAUSED" ? "#c46a12" : "#5c6370";
  const company = escapeXml(truncate(status?.companyName ?? "Pulsewatch", 18));
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="248" height="28" role="img" aria-label="${company}: ${label}">
  <rect width="248" height="28" rx="14" fill="#17181d"/>
  <circle cx="16" cy="14" r="5" fill="${fill}"/>
  <text x="28" y="18" fill="#f4f5f8" font-family="Verdana, sans-serif" font-size="11">${company}</text>
  <text x="236" y="18" fill="${fill}" font-family="Verdana, sans-serif" font-size="11" text-anchor="end">${label}</text>
</svg>`;
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
