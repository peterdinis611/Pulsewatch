import type { User, UserRole } from "@pulsewatch/db";
import type { PrismaService } from "./prisma.service";
import { sanitizeJson } from "./json-safe";

export async function writeAudit(
  prisma: PrismaService,
  actor: Pick<User, "id" | "email" | "role"> | null,
  action: string,
  entity: string,
  entityId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.client.auditLog.create({
    data: {
      actorUserId: actor?.id ?? null,
      action,
      entity,
      entityId,
      metadataJson: JSON.stringify({
        ...metadata,
        actorEmail: actor?.email ?? null,
        actorRole: actor?.role ?? null,
      }),
    },
  });
}

export function auditSummary(action: string, metadataJson: string | null): string {
  const metadata = parseMetadata(metadataJson);
  const name = text(metadata["name"]) ?? text(metadata["email"]) ?? text(metadata["companyName"]);
  switch (action) {
    case "monitor.create":
      return `Vytvoril monitor ${name ?? ""}`.trim();
    case "monitor.update":
      return `Upravil monitor ${name ?? ""}`.trim();
    case "monitor.pause":
      return `Pozastavil monitor ${name ?? ""}`.trim();
    case "monitor.resume":
      return `Obnovil monitor ${name ?? ""}`.trim();
    case "monitor.delete":
      return `Zmazal monitor ${name ?? ""}`.trim();
    case "monitor.run":
      return `Spustil kontrolu ${name ?? ""}`.trim();
    case "monitor.clone":
      return `Skopíroval monitor ${name ?? ""}`.trim();
    case "incident.note":
      return `Pridal poznámku k incidentu ${name ?? ""}`.trim();
    case "incident.resolve":
      return `Vyriešil incident ${name ?? ""}`.trim();
    case "incident.acknowledge":
      return `Potvrdil incident ${name ?? ""}`.trim();
    case "maintenance.create":
      return `Naplánoval údržbu ${name ?? ""}`.trim();
    case "maintenance.delete":
      return `Zrušil údržbu ${name ?? ""}`.trim();
    case "workspace.alerts":
      return "Upravil tichý režim alebo verejnú status stránku";
    case "incident.delete":
      return `Zmazal incident ${name ?? ""}`.trim();
    case "incident.delete_all":
      return `Zmazal všetky incidenty (${typeof metadata["count"] === "number" ? metadata["count"] : 0})`;
    case "email.test":
      return `Poslal testovací e-mail pre ${name ?? "monitor"}`;
    case "team.add":
      return `Pridal do tímu ${name ?? "člena"} ako ${text(metadata["role"]) ?? "člena"}`;
    case "team.role":
      return `Zmenil rolu ${name ?? "člena"} na ${text(metadata["role"]) ?? ""}`.trim();
    case "team.remove":
      return `Odobral z tímu ${name ?? "člena"}`;
    case "auth.login":
      return "Prihlásil sa";
    case "auth.register":
      return "Zaregistroval účet";
    case "auth.onboarding":
      return `Dokončil onboarding ${name ?? ""}`.trim();
    case "auth.password":
      return "Zmenil heslo";
    case "profile.update":
      return `Zmenil meno na ${name ?? ""}`.trim();
    case "session.revoke":
      return "Ukončil reláciu";
    case "session.revoke_others":
      return "Ukončil ostatné relácie";
    case "workspace.update":
      return `Zmenil názov firmy na ${name ?? ""}`.trim();
    case "workspace.public":
      return "Upravil text verejnej status stránky";
    case "workspace.logo":
      return metadata["removed"] === true ? "Zmazal logo status stránky" : "Nahral logo status stránky";
    default:
      return action;
  }
}

export function actorFromMetadata(metadataJson: string | null): {
  email: string | null;
  role: UserRole | null;
} {
  const metadata = parseMetadata(metadataJson);
  const role = metadata["actorRole"];
  return {
    email: text(metadata["actorEmail"]),
    role: role === "ADMIN" || role === "VIEWER" ? role : null,
  };
}

function parseMetadata(metadataJson: string | null): Record<string, unknown> {
  if (!metadataJson) {
    return {};
  }
  try {
    const parsed = sanitizeJson(JSON.parse(metadataJson));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return {};
  }
  return {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}
