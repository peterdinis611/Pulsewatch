import type { INestApplication } from "@nestjs/common";
import { SERVICE_TOKEN_HEADER } from "@pulsewatch/shared";
import { graphql } from "graphql";
import { assertSafeGraphqlDocument } from "./graphql-guard";
import express, { type Request, type Response } from "express";
import { createInternalRoot } from "./internal-schema";
import { PrismaService } from "./prisma.service";
import { PubSub } from "./pubsub";
import { SchedulerService } from "./scheduler.service";
import { expectedServiceToken, safeEqual } from "./security";

export function mountInternalGraphql(app: INestApplication): void {
  const prisma = app.get(PrismaService);
  const scheduler = app.get(SchedulerService);
  const pubsub = app.get(PubSub);
  const { schema, root } = createInternalRoot(prisma, scheduler, pubsub);
  const expectedToken = expectedServiceToken();
  const http = app.getHttpAdapter().getInstance();
  http.use("/internal/graphql", express.json({ limit: "32kb" }));

  http.post("/internal/graphql", async (req: Request, res: Response) => {
    const token = req.header(SERVICE_TOKEN_HEADER) ?? "";
    if (!safeEqual(token, expectedToken)) {
      res.status(401).json({
        errors: [{ message: "Invalid service token", extensions: { code: "UNAUTHENTICATED" } }],
      });
      return;
    }

    const body = req.body as { query?: string; variables?: Record<string, unknown> };
    if (!body.query) {
      res.status(400).json({
        errors: [{ message: "Missing query", extensions: { code: "BAD_USER_INPUT" } }],
      });
      return;
    }

    try {
      assertSafeGraphqlDocument(schema, body.query);
    } catch {
      res.status(400).json({
        errors: [{ message: "Query is not allowed", extensions: { code: "BAD_USER_INPUT" } }],
      });
      return;
    }

    const result = await graphql({
      schema,
      source: body.query,
      rootValue: root,
      variableValues: body.variables,
    });
    res.status(200).json({
      data: result.data,
      errors: result.errors?.map((error) => ({
        message: error.message,
        locations: error.locations,
        path: error.path,
        extensions: { code: error.extensions?.["code"] ?? "INTERNAL" },
      })),
    });
  });
}
