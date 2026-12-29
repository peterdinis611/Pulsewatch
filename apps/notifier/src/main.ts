import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { CORRELATION_HEADER, SERVICE_TOKEN_HEADER, createCorrelationId } from "@pulsewatch/shared";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";
import { logger } from "./logger";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const expectedToken = process.env["SERVICE_TOKEN"] ?? "dev-service-token";

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header(CORRELATION_HEADER);
    const correlationId = incoming && incoming.length > 0 ? incoming : createCorrelationId();
    res.setHeader(CORRELATION_HEADER, correlationId);

    if (req.path === "/graphql") {
      const token = req.header(SERVICE_TOKEN_HEADER);
      if (token !== expectedToken) {
        res.status(401).json({
          errors: [{ message: "Invalid service token", extensions: { code: "UNAUTHENTICATED" } }],
        });
        return;
      }
    }

    logger.info({ correlationId, method: req.method, path: req.path }, "request");
    next();
  });

  const port = Number(process.env["NOTIFIER_PORT"] ?? 3002);
  await app.listen(port);
  logger.info({ port }, "notifier listening");
}

void bootstrap();
