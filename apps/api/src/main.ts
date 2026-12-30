import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { CORRELATION_HEADER, createCorrelationId } from "@pulsewatch/shared";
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
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header(CORRELATION_HEADER);
    const correlationId = incoming && incoming.length > 0 ? incoming : createCorrelationId();
    req.headers[CORRELATION_HEADER] = correlationId;
    res.setHeader(CORRELATION_HEADER, correlationId);
    if (req.path !== "/internal/graphql") {
      logger.info({ correlationId, method: req.method, path: req.path }, "request");
    }
    next();
  });
  mountInternalGraphql(app);
  mountOpsHttp(app);

  const prisma = app.get(PrismaService);
  await seedUsers(prisma);

  const port = Number(process.env["API_PORT"] ?? 3000);
  let server: Awaited<ReturnType<typeof app.listen>>;
  try {
    server = await app.listen(port);
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const message = error instanceof Error ? error.message : String(error);
    if (code === "EADDRINUSE" || message.includes("EADDRINUSE")) {
      logger.error({ port }, "api port is already in use");
      process.exit(1);
    }
    throw error;
  }
  server.maxHeadersCount = 100;
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  logger.info({ port }, "api listening");
}

void bootstrap();
