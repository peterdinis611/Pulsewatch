export const CORRELATION_HEADER = "x-correlation-id";
export const SERVICE_TOKEN_HEADER = "x-service-token";
export const CSRF_HEADER = "x-csrf-token";

export const DEFAULT_INTERVAL_SECONDS = 60;
export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_FAILURES_TO_DOWN = 3;
export const DEFAULT_SUCCESSES_TO_UP = 2;
export const DEFAULT_LEASE_TTL_MS = 90_000;
export const WORKER_STALE_MS = 180_000;
export const WORKER_HEARTBEAT_INTERVAL_MS = 60_000;
export const WORKER_LEASE_IDLE_MS = 60_000;
export const WORKER_LEASE_BUSY_MS = 60_000;
export const UI_REFETCH_MS = 60_000;
export const LOG_SUMMARY_MS = 60_000;
export const RAW_RESULT_RETENTION_DAYS = 90;
export const SSL_EXPIRY_WARNING_DAYS = 14;
export const GRAPHQL_DEADLINE_MS = 5_000;
export const NOTIFICATION_DEADLINE_MS = 15_000;
export const GRAPHQL_MAX_RETRIES = 5;

export const GRAPHQL_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "BAD_USER_INPUT",
  "NOT_FOUND",
  "CONFLICT",
  "FAILED_PRECONDITION",
  "UNAVAILABLE",
] as const;

export type GraphqlErrorCode = (typeof GRAPHQL_ERROR_CODES)[number];

export function createCorrelationId(): string {
  return crypto.randomUUID();
}

export function isGraphqlErrorCode(value: string): value is GraphqlErrorCode {
  return (GRAPHQL_ERROR_CODES as readonly string[]).includes(value);
}
