import { Inject } from "@nestjs/common";
import { Parent, ResolveField, Resolver } from "@nestjs/graphql";
import { PrismaService } from "./prisma.service";

@Resolver("IncidentRecord")
export class IncidentFieldsResolver {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @ResolveField("notes")
  async notes(@Parent() incident: { id: string; notes?: unknown[] }) {
    if (incident.notes) {
      return incident.notes;
    }
    return this.prisma.client.incidentNote.findMany({
      where: { incidentId: incident.id },
      orderBy: { createdAt: "asc" },
    });
  }

  @ResolveField("timeline")
  async timeline(
    @Parent()
    incident: {
      id: string;
      cause: string;
      startedAt: Date;
      endedAt: Date | null;
      acknowledgedAt: Date | null;
      acknowledgedByEmail: string | null;
      resolvedByEmail?: string | null;
      notes?: Array<{ id: string; body: string; authorEmail: string; createdAt: Date }>;
      timeline?: unknown[];
    },
  ) {
    if (incident.timeline) {
      return incident.timeline;
    }
    const notes =
      incident.notes ??
      (await this.prisma.client.incidentNote.findMany({
        where: { incidentId: incident.id },
        orderBy: { createdAt: "asc" },
      }));
    return [
      {
        id: `${incident.id}-opened`,
        kind: "OPENED",
        actorEmail: null,
        message: incident.cause,
        createdAt: incident.startedAt,
      },
      ...(incident.acknowledgedAt
        ? [
            {
              id: `${incident.id}-ack`,
              kind: "ACKNOWLEDGED",
              actorEmail: incident.acknowledgedByEmail,
              message: "Incident potvrdený, pripomienky sa zastavili.",
              createdAt: incident.acknowledgedAt,
            },
          ]
        : []),
      ...notes.map((note) => ({
        id: note.id,
        kind: "NOTE",
        actorEmail: note.authorEmail,
        message: note.body,
        createdAt: note.createdAt,
      })),
      ...(incident.endedAt
        ? [
            {
              id: `${incident.id}-ended`,
              kind: incident.resolvedByEmail ? "RESOLVED" : "RECOVERED",
              actorEmail: incident.resolvedByEmail ?? null,
              message: incident.resolvedByEmail ? "Incident vyriešil admin." : "Služba sa obnovila.",
              createdAt: incident.endedAt,
            },
          ]
        : []),
    ].sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
  }
}
