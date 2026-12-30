import {
  CORRELATION_HEADER,
  GRAPHQL_DEADLINE_MS,
  GRAPHQL_MAX_RETRIES,
  SERVICE_TOKEN_HEADER,
  createCorrelationId,
} from "@pulsewatch/shared";
import { logger } from "./logger";

export async function internalGraphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const url = process.env["API_INTERNAL_GRAPHQL_URL"] ?? "http://localhost:3000/internal/graphql";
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
      logger.warn({ attempt, correlationId, err: error }, "internal graphql retry");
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
