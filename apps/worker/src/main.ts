import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { CORRELATION_HEADER, createCorrelationId } from "@pulsewatch/shared";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";
import { logger } from "./logger";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header(CORRELATION_HEADER);
    const correlationId = incoming && incoming.length > 0 ? incoming : createCorrelationId();
    res.setHeader(CORRELATION_HEADER, correlationId);
    next();
  });

  const port = Number(process.env["WORKER_PORT"] ?? 3001);
  await app.listen(port);
  logger.info(
    {
      port,
      instanceId: process.env["WORKER_INSTANCE_ID"] ?? "worker-1",
      api: process.env["API_INTERNAL_GRAPHQL_URL"] ?? "http://localhost:3000/internal/graphql",
    },
    "worker listening",
  );
}

void bootstrap();
