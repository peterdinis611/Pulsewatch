import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../generated/client/client";

export { PrismaClient } from "../generated/client/client";
export type {
  Prisma,
  User,
  UserRole,
  Monitor,
  MonitorType,
  Worker,
  Incident,
  CheckResult,
} from "../generated/client/client";

let envLoaded = false;

export function resolveSqliteUrl(databaseUrl = process.env["DATABASE_URL"]): string {
  loadLocalEnv();
  const rawUrl = databaseUrl ?? process.env["DATABASE_URL"] ?? defaultDatabaseUrl();
  if (!rawUrl) {
    throw new Error("DATABASE_URL is required");
  }
  return absolutizeSqliteUrl(rawUrl);
}

export function createPrismaClient(
  databaseUrl = resolveSqliteUrl(),
): PrismaClient {
  const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
  return new PrismaClient({ adapter });
}

export async function pingDatabase(client: PrismaClient): Promise<void> {
  await client.$queryRaw`SELECT 1`;
}

function loadLocalEnv(): void {
  if (envLoaded) {
    return;
  }
  envLoaded = true;
  for (const file of envFiles()) {
    if (existsSync(file)) {
      loadDotenv({ path: file, override: false, quiet: true });
    }
  }
}

function envFiles(): string[] {
  return [
    resolve(process.cwd(), ".env"),
    resolve(dbPackageRoot(), ".env"),
    resolve(repoRoot(), ".env"),
  ];
}

function defaultDatabaseUrl(): string | undefined {
  if (process.env["NODE_ENV"] === "production") {
    return undefined;
  }
  return `file:${resolve(dbPackageRoot(), "dev.db")}`;
}

function absolutizeSqliteUrl(databaseUrl: string): string {
  if (!databaseUrl.startsWith("file:")) {
    return databaseUrl;
  }
  const rest = databaseUrl.slice("file:".length);
  const queryIndex = rest.indexOf("?");
  const filePath = queryIndex === -1 ? rest : rest.slice(0, queryIndex);
  const suffix = queryIndex === -1 ? "" : rest.slice(queryIndex);
  if (!filePath || isAbsolute(filePath)) {
    return databaseUrl;
  }
  const candidates = [
    resolve(process.cwd(), filePath),
    resolve(dbPackageRoot(), filePath),
    resolve(repoRoot(), filePath),
  ];
  const existing = candidates.find((candidate) => existsSync(candidate));
  const chosen = existing ?? resolve(dbPackageRoot(), filePath.replace(/^\.\//, ""));
  return `file:${chosen}${suffix}`;
}

function dbPackageRoot(): string {
  const here = __dirname.replace(/\\/g, "/");
  if (here.endsWith("/dist/src") || here.endsWith("/src")) {
    return resolve(__dirname, here.endsWith("/dist/src") ? "../.." : "..");
  }
  return resolve(__dirname, "..");
}

function repoRoot(): string {
  return resolve(dbPackageRoot(), "../..");
}
