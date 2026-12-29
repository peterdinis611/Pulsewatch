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

export function resolveSqliteUrl(databaseUrl = process.env["DATABASE_URL"]): string {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }
  return databaseUrl;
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
