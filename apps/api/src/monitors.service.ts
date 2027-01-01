import { randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { MonitorType } from "@pulsewatch/db";
import {
  DEFAULT_FAILURES_TO_DOWN,
  DEFAULT_INTERVAL_SECONDS,
  DEFAULT_SUCCESSES_TO_UP,
  DEFAULT_TIMEOUT_MS,
} from "@pulsewatch/shared";
import { graphqlError } from "./auth";
import { encryptSecret } from "./crypto";
import { PrismaService } from "./prisma.service";

interface HeaderInput {
  name: string;
  value: string;
  sensitive?: boolean;
}

export interface CreateMonitorInput {
  name: string;
  type: MonitorType;
  target?: string | null;
  intervalSeconds?: number;
  timeoutMs?: number;
  httpMethod?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "QUERY";
  headers?: HeaderInput[] | null;
  expectedStatus?: number | null;
  searchText?: string | null;
  recipients: string[];
  failuresToDown?: number;
  successesToUp?: number;
  reminderIntervalSeconds?: number | null;
  showOnStatusPage?: boolean;
  groupName?: string | null;
  tags?: string[] | null;
}

export type UpdateMonitorInput = Partial<Omit<CreateMonitorInput, "type">>;

@Injectable()
export class MonitorsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(input: CreateMonitorInput) {
    this.assertInput(input.type, input.target, input.recipients);
    const heartbeatToken = input.type === "HEARTBEAT" ? randomBytes(24).toString("hex") : null;
    return this.prisma.client.monitor.create({
      data: {
        name: input.name.trim(),
        type: input.type,
        target: (input.target ?? "").trim(),
        intervalSeconds: input.intervalSeconds ?? DEFAULT_INTERVAL_SECONDS,
        timeoutMs: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        httpMethod: input.type === "HTTP" ? (input.httpMethod ?? "GET") : null,
        expectedStatus: input.expectedStatus ?? (input.type === "HTTP" ? 200 : null),
        searchText: input.searchText ?? null,
        failuresToDown: input.failuresToDown ?? DEFAULT_FAILURES_TO_DOWN,
        successesToUp: input.successesToUp ?? DEFAULT_SUCCESSES_TO_UP,
        reminderIntervalSeconds: input.reminderIntervalSeconds ?? null,
        showOnStatusPage: input.showOnStatusPage ?? true,
        groupName: normalizeGroup(input.groupName),
        heartbeatToken,
        status: "UNKNOWN",
        headers: {
          create: (input.headers ?? []).map((header) => ({
            name: header.name,
            valueEncrypted: encryptSecret(header.value),
            sensitive: Boolean(header.sensitive),
          })),
        },
        recipients: {
          create: uniqueEmails(input.recipients).map((email) => ({ email })),
        },
        tags: {
          create: normalizeTags(input.tags).map((name) => ({ name })),
        },
      },
      include: monitorInclude,
    });
  }

  async update(id: string, input: UpdateMonitorInput) {
    const existing = await this.requireMonitor(id);
    if (input.recipients) {
      this.assertInput(existing.type, input.target ?? existing.target, input.recipients);
    }
    await this.prisma.client.$transaction(async (tx) => {
      await tx.monitor.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.target !== undefined ? { target: (input.target ?? "").trim() } : {}),
          ...(input.intervalSeconds !== undefined ? { intervalSeconds: input.intervalSeconds } : {}),
          ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
          ...(input.httpMethod !== undefined ? { httpMethod: input.httpMethod } : {}),
          ...(input.expectedStatus !== undefined ? { expectedStatus: input.expectedStatus } : {}),
          ...(input.searchText !== undefined ? { searchText: input.searchText } : {}),
          ...(input.failuresToDown !== undefined ? { failuresToDown: input.failuresToDown } : {}),
          ...(input.successesToUp !== undefined ? { successesToUp: input.successesToUp } : {}),
          ...(input.reminderIntervalSeconds !== undefined
            ? { reminderIntervalSeconds: input.reminderIntervalSeconds }
            : {}),
          ...(input.showOnStatusPage !== undefined ? { showOnStatusPage: input.showOnStatusPage } : {}),
          ...(input.groupName !== undefined ? { groupName: normalizeGroup(input.groupName) } : {}),
        },
      });
      if (input.tags) {
        await tx.monitorTag.deleteMany({ where: { monitorId: id } });
        await tx.monitorTag.createMany({
          data: normalizeTags(input.tags).map((name) => ({ monitorId: id, name })),
        });
      }
      if (input.headers) {
        const previous = await tx.monitorHeader.findMany({ where: { monitorId: id } });
        const previousByName = new Map(previous.map((header) => [header.name, header]));
        await tx.monitorHeader.deleteMany({ where: { monitorId: id } });
        await tx.monitorHeader.createMany({
          data: input.headers
            .filter((header) => header.name.trim().length > 0)
            .map((header) => {
              const existing = previousByName.get(header.name.trim());
              const keepSecret =
                Boolean(header.sensitive) && header.value.trim().length === 0 && existing?.sensitive;
              return {
                monitorId: id,
                name: header.name.trim(),
                valueEncrypted: keepSecret && existing ? existing.valueEncrypted : encryptSecret(header.value),
                sensitive: Boolean(header.sensitive),
              };
            }),
        });
      }
      if (input.recipients) {
        await tx.monitorRecipient.deleteMany({ where: { monitorId: id } });
        await tx.monitorRecipient.createMany({
          data: uniqueEmails(input.recipients).map((email) => ({ monitorId: id, email })),
        });
      }
    });
    return this.requireMonitor(id);
  }

  async pause(id: string) {
    await this.requireMonitor(id);
    return this.prisma.client.monitor.update({
      where: { id },
      data: { status: "PAUSED", pausedAt: new Date() },
      include: monitorInclude,
    });
  }

  async resume(id: string) {
    await this.requireMonitor(id);
    return this.prisma.client.monitor.update({
      where: { id },
      data: { status: "UNKNOWN", pausedAt: null, nextCheckAt: new Date() },
      include: monitorInclude,
    });
  }

  async clone(id: string, name?: string | null, target?: string | null) {
    const source = await this.requireMonitor(id);
    const nextName = (name ?? `${source.name} kópia`).trim();
    if (nextName.length < 2 || nextName.length > 80) {
      throw graphqlError("BAD_USER_INPUT", "Názov kópie musí mať 2 až 80 znakov.");
    }
    return this.create({
      name: nextName,
      type: source.type,
      target: source.type === "HEARTBEAT" ? null : (target ?? source.target),
      intervalSeconds: source.intervalSeconds,
      timeoutMs: source.timeoutMs,
      ...(source.httpMethod ? { httpMethod: source.httpMethod } : {}),
      expectedStatus: source.expectedStatus,
      searchText: source.searchText,
      recipients: source.recipients.map((item) => item.email),
      failuresToDown: source.failuresToDown,
      successesToUp: source.successesToUp,
      reminderIntervalSeconds: source.reminderIntervalSeconds,
      showOnStatusPage: source.showOnStatusPage,
      groupName: source.groupName,
      tags: source.tags.map((item) => item.name),
      headers: source.headers.map((header) => ({
        name: header.name,
        value: "",
        sensitive: header.sensitive,
      })),
    }).then(async (created) => {
      if (source.headers.length === 0) {
        return created;
      }
      await this.prisma.client.monitorHeader.deleteMany({ where: { monitorId: created.id } });
      await this.prisma.client.monitorHeader.createMany({
        data: source.headers.map((header) => ({
          monitorId: created.id,
          name: header.name,
          valueEncrypted: header.valueEncrypted,
          sensitive: header.sensitive,
        })),
      });
      return this.requireMonitor(created.id);
    });
  }

  async remove(id: string) {
    await this.requireMonitor(id);
    await this.prisma.client.monitor.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return true;
  }

  async requireMonitor(id: string) {
    const monitor = await this.prisma.client.monitor.findFirst({
      where: { id, deletedAt: null },
      include: monitorInclude,
    });
    if (!monitor) {
      throw graphqlError("NOT_FOUND", "Monitor not found");
    }
    return monitor;
  }

  private assertInput(type: MonitorType, target: string | null | undefined, recipients: string[]) {
    if (type !== "HEARTBEAT" && (!target || target.trim().length === 0)) {
      throw graphqlError("BAD_USER_INPUT", "Target is required");
    }
    if (recipients.length === 0) {
      throw graphqlError("BAD_USER_INPUT", "At least one recipient is required");
    }
  }
}

const monitorInclude = { headers: true, recipients: true, tags: true } as const;

function uniqueEmails(emails: string[]): string[] {
  return [...new Set(emails.map((email) => email.normalize("NFKC").trim().toLowerCase()).filter(Boolean))];
}

export function normalizeGroup(value: string | null | undefined): string | null {
  const group = value?.normalize("NFKC").trim() ?? "";
  if (!group) {
    return null;
  }
  if (group.length > 40) {
    throw graphqlError("BAD_USER_INPUT", "Skupina môže mať najviac 40 znakov.");
  }
  return group;
}

export function normalizeTags(tags: string[] | null | undefined): string[] {
  const unique = [...new Set((tags ?? []).map((tag) => tag.normalize("NFKC").trim()).filter(Boolean))];
  if (unique.length > 8) {
    throw graphqlError("BAD_USER_INPUT", "Monitor môže mať najviac 8 štítkov.");
  }
  for (const tag of unique) {
    if (tag.length > 24) {
      throw graphqlError("BAD_USER_INPUT", "Štítok môže mať najviac 24 znakov.");
    }
  }
  return unique;
}
