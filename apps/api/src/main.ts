import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { CORRELATION_HEADER, createCorrelationId } from "@pulsewatch/shared";
import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import { AppModule } from "./app.module";
import { mountInternalGraphql } from "./internal-http";
import { logger } from "./logger";
import { PrismaService } from "./prisma.service";
import { seedUsers } from "./seed";
import { applySecurityHeaders, assertRuntimeSecrets } from "./security";

async function bootstrap(): Promise<void> {
  assertRuntimeSecrets();
  const app = await NestFactory.create(AppModule, {
    cors: {
      origin: ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173"],
      credentials: true,
    },
    bodyParser: true,
  });
  app.enableShutdownHooks();
  app.use(applySecurityHeaders);
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header(CORRELATION_HEADER);
    const correlationId = incoming && incoming.length > 0 ? incoming : createCorrelationId();
    req.headers[CORRELATION_HEADER] = correlationId;
    res.setHeader(CORRELATION_HEADER, correlationId);
    logger.info({ correlationId, method: req.method, path: req.path }, "request");
    next();
  });
  mountInternalGraphql(app);

  const prisma = app.get(PrismaService);
  await seedUsers(prisma);

  const port = Number(process.env["API_PORT"] ?? 3000);
  await app.listen(port);
  logger.info({ port }, "api listening");
}

void bootstrap();
