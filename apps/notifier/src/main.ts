import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { CORRELATION_HEADER, LOG_SUMMARY_MS, SERVICE_TOKEN_HEADER, createCorrelationId } from "@pulsewatch/shared";
import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";
import { logger } from "./logger";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const expectedToken = process.env["SERVICE_TOKEN"] ?? "dev-service-token";

  let traffic = 0;
  const summaryTimer = setInterval(() => {
    if (traffic === 0) {
      return;
    }
    logger.info({ requests: traffic }, "minute traffic");
    traffic = 0;
  }, LOG_SUMMARY_MS);
  summaryTimer.unref();

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header(CORRELATION_HEADER);
    const correlationId = incoming && incoming.length > 0 ? incoming : createCorrelationId();
    res.setHeader(CORRELATION_HEADER, correlationId);
    if (req.path !== "/health") {
      traffic += 1;
    }

    if (req.path === "/graphql") {
      const token = req.header(SERVICE_TOKEN_HEADER);
      if (!token || !safeEqual(token, expectedToken)) {
        res.status(401).json({
          errors: [{ message: "Invalid service token", extensions: { code: "UNAUTHENTICATED" } }],
        });
        return;
      }
    }

    next();
  });

  const port = Number(process.env["NOTIFIER_PORT"] ?? 3002);
  try {
    await app.listen(port);
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const message = error instanceof Error ? error.message : String(error);
    if (code === "EADDRINUSE" || message.includes("EADDRINUSE")) {
      logger.error({ port }, "notifier port is already in use");
      process.exit(1);
    }
    throw error;
  }
  logger.info({ port }, "notifier listening");
}

function safeEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

void bootstrap();
