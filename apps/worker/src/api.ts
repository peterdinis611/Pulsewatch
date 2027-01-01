import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CORRELATION_HEADER,
  GRAPHQL_DEADLINE_MS,
  GRAPHQL_MAX_RETRIES,
  SERVICE_TOKEN_HEADER,
  createCorrelationId,
} from "@pulsewatch/shared";
import { logger } from "./logger";

export async function internalGraphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const url = await resolveInternalGraphqlUrl();
  const token = process.env["SERVICE_TOKEN"] ?? "dev-service-token";
  let lastError: unknown;
  for (let attempt = 1; attempt <= GRAPHQL_MAX_RETRIES; attempt += 1) {
    const correlationId = createCorrelationId();
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [SERVICE_TOKEN_HEADER]: token,
          [CORRELATION_HEADER]: correlationId,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(Number(process.env["GRAPHQL_DEADLINE_MS"] ?? GRAPHQL_DEADLINE_MS)),
      });
      const contentType = response.headers.get("content-type") ?? "";
      const body = await response.text();
      if (!contentType.includes("json")) {
        throw new Error(`API returned ${response.status} without GraphQL JSON`);
      }
      if (response.status >= 500) {
        throw new Error(`API ${response.status}`);
      }
      const payload = JSON.parse(body) as { data?: T; errors?: Array<{ message: string }> };
      if (!response.ok || payload.errors?.length) {
        throw new Error(payload.errors?.[0]?.message ?? `API ${response.status}`);
      }
      if (!payload.data) {
        throw new Error("API returned no data");
      }
      return payload.data;
    } catch (error) {
      lastError = error;
      const delay = Math.min(1000 * 2 ** (attempt - 1), 4000) + Math.floor(Math.random() * 120);
      if (attempt === GRAPHQL_MAX_RETRIES) {
        logger.warn({ attempt, correlationId, err: error }, "internal graphql retry");
      }
      await sleep(delay);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("internal graphql failed");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function resolveInternalGraphqlUrl(): Promise<string> {
  const explicit = process.env["API_INTERNAL_GRAPHQL_URL"]?.trim();
  if (explicit) {
    return explicit;
  }
  const filePort = readApiPortFile();
  const ports = filePort ? [filePort, 3000, 3100, 3101] : [3000, 3100, 3101];
  for (const port of [...new Set(ports)]) {
    if (await isPulsewatchApi(port)) {
      return `http://127.0.0.1:${port}/internal/graphql`;
    }
  }
  return `http://127.0.0.1:${filePort ?? 3000}/internal/graphql`;
}

function readApiPortFile(): number | null {
  try {
    const raw = readFileSync(resolve(process.cwd(), "../../packages/db/.pulsewatch-api-port"), "utf8").trim();
    const port = Number(raw);
    return Number.isInteger(port) && port > 0 ? port : null;
  } catch {
    return null;
  }
}

async function isPulsewatchApi(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    const type = response.headers.get("content-type") ?? "";
    const body = await response.text();
    return response.ok && type.includes("json") && body.includes("status");
  } catch {
    return false;
  }
}
