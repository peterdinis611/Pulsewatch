import "reflect-metadata";
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import { CORRELATION_HEADER, LOG_SUMMARY_MS, createCorrelationId } from "@pulsewatch/shared";
import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import { AppModule } from "./app.module";
import { mountInternalGraphql } from "./internal-http";
import { mountOpsHttp } from "./ops-http";
import { logger } from "./logger";
import { PrismaService } from "./prisma.service";
import { seedUsers } from "./seed";
import { applyHttpGuards, trustProxySetting } from "./http-guard";
import { allowedOrigins, applySecurityHeaders, assertRuntimeSecrets } from "./security";

async function bootstrap(): Promise<void> {
  assertRuntimeSecrets();
  const app = await NestFactory.create(AppModule, {
    cors: {
      origin: allowedOrigins(),
      credentials: true,
    },
    bodyParser: true,
  });
  app.enableShutdownHooks();
  const httpServer = app.getHttpAdapter().getInstance() as { set: (key: string, value: unknown) => void };
  httpServer.set("trust proxy", trustProxySetting());
  app.use(applySecurityHeaders);
  app.use(applyHttpGuards);
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));
  const traffic = { publicGraphql: 0, internalGraphql: 0, other: 0 };
  const summaryTimer = setInterval(() => {
    const total = traffic.publicGraphql + traffic.internalGraphql + traffic.other;
    if (total === 0) {
      return;
    }
    logger.info({ ...traffic, total }, "minute traffic");
    traffic.publicGraphql = 0;
    traffic.internalGraphql = 0;
    traffic.other = 0;
  }, LOG_SUMMARY_MS);
  summaryTimer.unref();
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header(CORRELATION_HEADER);
    const correlationId = incoming && incoming.length > 0 ? incoming : createCorrelationId();
    req.headers[CORRELATION_HEADER] = correlationId;
    res.setHeader(CORRELATION_HEADER, correlationId);
    if (req.path === "/graphql") {
      traffic.publicGraphql += 1;
    } else if (req.path === "/internal/graphql") {
      traffic.internalGraphql += 1;
    } else if (req.path !== "/health") {
      traffic.other += 1;
    }
    next();
  });
  mountInternalGraphql(app);
  mountOpsHttp(app);

  const prisma = app.get(PrismaService);
  await seedUsers(prisma);

  const preferred = Number(process.env["API_PORT"] ?? 3000);
  const candidates = process.env["API_PORT"] ? [preferred] : uniquePorts([preferred, 3100, 3101]);
  let server: Awaited<ReturnType<typeof app.listen>> | undefined;
  let port = preferred;
  for (const candidate of candidates) {
    try {
      server = await app.listen(candidate);
      port = candidate;
      break;
    } catch (error) {
      if (!isAddrInUse(error)) {
        throw error;
      }
      logger.warn({ port: candidate }, "api port is already in use");
    }
  }
  if (!server) {
    logger.error({ candidates }, "api port is already in use");
    process.exit(1);
  }
  if (!process.env["PUBLIC_API_URL"]) {
    process.env["PUBLIC_API_URL"] = `http://localhost:${port}`;
  }
  writeApiPortFile(port);
  server.maxHeadersCount = 100;
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  logger.info({ port }, "api listening");
}

function uniquePorts(ports: number[]): number[] {
  return [...new Set(ports.filter((port) => Number.isInteger(port) && port > 0))];
}

function isAddrInUse(error: unknown): boolean {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : String(error);
  return code === "EADDRINUSE" || message.includes("EADDRINUSE");
}

function writeApiPortFile(port: number): void {
  const file = resolve(process.cwd(), "../../packages/db/.pulsewatch-api-port");
  try {
    writeFileSync(file, `${port}\n`, "utf8");
  } catch (error) {
    logger.warn({ err: error, file }, "could not write api port file");
  }
}

void bootstrap();
