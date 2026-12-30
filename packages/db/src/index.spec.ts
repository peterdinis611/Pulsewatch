import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrismaClient, pingDatabase, resolveSqliteUrl } from "./index";

describe("database client", () => {
  it("connects to a SQLite file and answers SELECT 1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pulsewatch-db-"));
    const client = createPrismaClient(`file:${join(dir, "test.db")}`);
    await pingDatabase(client);
    await client.$disconnect();
  });

  it("resolves a relative SQLite URL to the package database file", () => {
    const previous = process.env["DATABASE_URL"];
    process.env["DATABASE_URL"] = "file:./dev.db";
    try {
      expect(resolveSqliteUrl()).toBe(`file:${join(__dirname, "..", "dev.db")}`);
    } finally {
      if (previous === undefined) {
        delete process.env["DATABASE_URL"];
      } else {
        process.env["DATABASE_URL"] = previous;
      }
    }
  });
});
