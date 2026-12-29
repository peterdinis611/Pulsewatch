import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type GraphqlSurface = "api.public" | "api.internal" | "notifier";

const SCHEMA_FILES: Record<GraphqlSurface, string> = {
  "api.public": "api.public.graphql",
  "api.internal": "api.internal.graphql",
  notifier: "notifier.graphql",
};

export function schemaPath(surface: GraphqlSurface): string {
  return join(packageRoot(), "schema", SCHEMA_FILES[surface]);
}

export function readSchema(surface: GraphqlSurface): string {
  return readFileSync(schemaPath(surface), "utf8");
}

function packageRoot(): string {
  return join(dirname(__filename), "..");
}

export * from "./generated/api-public";
export type {
  LeaseJobsInput,
  ReportCheckResultInput,
  WorkerHeartbeatInput,
} from "./generated/api-internal";
export type { SendNotificationInput, SendTestEmailInput } from "./generated/notifier";
