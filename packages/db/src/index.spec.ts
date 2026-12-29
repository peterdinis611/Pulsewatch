import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrismaClient, pingDatabase } from "./index";

describe("database client", () => {
  it("connects to a SQLite file and answers SELECT 1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pulsewatch-db-"));
    const client = createPrismaClient(`file:${join(dir, "test.db")}`);
    await pingDatabase(client);
    await client.$disconnect();
  });
});
