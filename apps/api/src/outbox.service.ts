import { Inject, Injectable } from "@nestjs/common";
import { SERVICE_TOKEN_HEADER } from "@pulsewatch/shared";
import { activeMaintenance, isQuietNow, quietEndsAt } from "./ops-policy";
import { PrismaService } from "./prisma.service";
import { logger } from "./logger";

@Injectable()
export class OutboxService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async dispatch(): Promise<void> {
    const now = new Date();
    const workspace = await this.prisma.client.workspace.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default", companyName: "" },
    });
    const due = await this.prisma.client.notificationOutbox.findMany({
      where: {
        status: { in: ["PENDING", "FAILED"] },
        nextAttemptAt: { lte: now },
      },
      include: { monitor: { include: { recipients: true } } },
      orderBy: { createdAt: "asc" },
      take: 20,
    });
    for (const item of due) {
      if (
        item.monitorId &&
        (item.type === "DOWN" || item.type === "RECOVERY" || item.type === "REMINDER") &&
        (await activeMaintenance(this.prisma, item.monitorId, now))
      ) {
        await this.prisma.client.notificationOutbox.update({
          where: { id: item.id },
          data: { nextAttemptAt: new Date(now.getTime() + 60_000), lastError: "Údržbové okno" },
        });
        continue;
      }
      if ((item.type === "DOWN" || item.type === "REMINDER") && isQuietNow(workspace, now)) {
        await this.prisma.client.notificationOutbox.update({
          where: { id: item.id },
          data: { nextAttemptAt: quietEndsAt(workspace, now), lastError: "Tichý režim" },
        });
        continue;
      }
      await this.sendOne(item);
    }
  }

  private async sendOne(
    item: {
      id: string;
      idempotencyKey: string;
      type: string;
      payloadJson: string;
      attemptCount: number;
      maxAttempts: number;
      monitor: { name: string; recipients: Array<{ email: string }> } | null;
    },
  ): Promise<void> {
    const claimed = await this.prisma.client.notificationOutbox.updateMany({
      where: { id: item.id, status: { in: ["PENDING", "FAILED"] } },
      data: { status: "PROCESSING", attemptCount: { increment: 1 } },
    });
    if (claimed.count === 0) {
      return;
    }
    const payload = parsePayload(item.payloadJson);
    const recipients = recipientsOf(payload, item.monitor);
    try {
      const result =
        item.type === "TEST"
          ? await callNotifier("sendTestEmail", {
              input: {
                idempotencyKey: item.idempotencyKey,
                recipients,
                monitorName: typeof payload["monitorName"] === "string" ? payload["monitorName"] : item.monitor?.name ?? "monitor",
              },
            })
          : await callNotifier("sendNotification", {
              input: {
                idempotencyKey: item.idempotencyKey,
                type: item.type,
                recipients,
                payload,
              },
            });
      const status = result.status === "DUPLICATE" ? "DUPLICATE" : "SENT";
      await this.prisma.client.notificationOutbox.update({
        where: { id: item.id },
        data: { status: "SENT", lastError: null },
      });
      if (recipients.length > 0) {
        await this.prisma.client.notificationDelivery.createMany({
          data: recipients.map((recipient, index) => ({
            outboxId: item.id,
            idempotencyKey: item.idempotencyKey,
            recipient,
            status,
            providerId: result.providerIds[index] ?? result.providerIds[0] ?? null,
          })),
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Odoslanie zlyhalo";
      const attempts = item.attemptCount + 1;
      const dead = attempts >= item.maxAttempts;
      await this.prisma.client.notificationOutbox.update({
        where: { id: item.id },
        data: {
          status: dead ? "DEAD" : "FAILED",
          lastError: message.slice(0, 400),
          nextAttemptAt: new Date(Date.now() + Math.min(15 * 60_000, Math.max(60_000, 2 ** attempts * 1000))),
        },
      });
      await this.prisma.client.notificationDelivery.create({
        data: {
          outboxId: item.id,
          idempotencyKey: item.idempotencyKey,
          recipient: recipients[0] ?? "unknown",
          status: "FAILED",
          errorMessage: message.slice(0, 400),
        },
      });
      logger.error({ err: message, outboxId: item.id }, "outbox send failed");
    }
  }
}

function parsePayload(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return {};
  }
  return {};
}

function recipientsOf(
  payload: Record<string, unknown>,
  monitor: { recipients: Array<{ email: string }> } | null,
): string[] {
  if (Array.isArray(payload["recipients"])) {
    return payload["recipients"].filter((item): item is string => typeof item === "string");
  }
  return monitor?.recipients.map((item) => item.email) ?? [];
}

async function callNotifier(
  field: "sendNotification" | "sendTestEmail",
  variables: Record<string, unknown>,
): Promise<{ status: string; providerIds: string[] }> {
  const url = process.env["NOTIFIER_GRAPHQL_URL"] ?? "http://localhost:3002/graphql";
  const token = process.env["SERVICE_TOKEN"] ?? "dev-service-token";
  const query =
    field === "sendTestEmail"
      ? `mutation SendTest($input: SendTestEmailInput!) { sendTestEmail(input: $input) { status providerIds } }`
      : `mutation Send($input: SendNotificationInput!) { sendNotification(input: $input) { status providerIds } }`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [SERVICE_TOKEN_HEADER]: token,
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json()) as {
    data?: Record<string, { status: string; providerIds: string[] }>;
    errors?: Array<{ message: string }>;
  };
  if (!response.ok || body.errors?.length) {
    throw new Error(body.errors?.[0]?.message ?? `Notifier HTTP ${response.status}`);
  }
  const payload = body.data?.[field];
  if (!payload) {
    throw new Error("Notifier returned empty payload");
  }
  return payload;
}
