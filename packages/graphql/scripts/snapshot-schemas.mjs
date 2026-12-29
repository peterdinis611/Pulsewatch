import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const snapshotDir = join(root, "schema-snapshot");
mkdirSync(snapshotDir, { recursive: true });

for (const file of ["api.public.graphql", "api.internal.graphql", "notifier.graphql"]) {
  copyFileSync(join(root, "schema", file), join(snapshotDir, file));
}
