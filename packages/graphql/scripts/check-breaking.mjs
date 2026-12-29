import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSchema } from "graphql";
import { diff } from "@graphql-inspector/core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = ["api.public.graphql", "api.internal.graphql", "notifier.graphql"];

let breaking = 0;

for (const file of files) {
  const currentPath = join(root, "schema", file);
  const snapshotPath = join(root, "schema-snapshot", file);
  if (!existsSync(snapshotPath)) {
    throw new Error(`Missing schema snapshot for ${file}. Run snapshot first.`);
  }

  const current = buildSchema(readFileSync(currentPath, "utf8"));
  const previous = buildSchema(readFileSync(snapshotPath, "utf8"));
  const changes = await diff(previous, current);
  const breakingChanges = changes.filter((change) => change.criticality.level === "BREAKING");
  if (breakingChanges.length > 0) {
    breaking += breakingChanges.length;
    for (const change of breakingChanges) {
      console.error(`[${file}] ${change.message}`);
    }
  }
}

if (breaking > 0) {
  process.exit(1);
}

console.log("GraphQL schemas are backward compatible with the snapshot.");
