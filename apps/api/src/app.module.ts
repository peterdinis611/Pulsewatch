import { Module, type MiddlewareConsumer, type NestModule } from "@nestjs/common";
import { GraphQLModule } from "@nestjs/graphql";
import { ApolloDriver, type ApolloDriverConfig } from "@nestjs/apollo";
import { schemaPath } from "@pulsewatch/graphql";
import cookieParser from "cookie-parser";
import type { Request, Response } from "express";
import { assertSubscriptionOrigin, resolveSession, type GqlContext } from "./auth";
import { publicValidationRules } from "./graphql-guard";
import { HealthController } from "./health.controller";
import { IncidentFieldsResolver } from "./incident.fields";
import { MonitorFieldsResolver } from "./monitor.fields";
import { NotificationFieldsResolver } from "./notification.fields";
import { MonitorsService } from "./monitors.service";
import { PrismaModule } from "./prisma.module";
import { PrismaService } from "./prisma.service";
import { PublicResolvers, publicScalarResolvers } from "./public.resolvers";
import { PubSub } from "./pubsub";
import { OutboxService } from "./outbox.service";
import { RetentionService } from "./retention.service";
import { RuntimeService } from "./runtime.service";
import { SchedulerService } from "./scheduler.service";
import { WorkerFieldsResolver } from "./worker.fields";
import { WorkspaceFieldsResolver } from "./workspace.fields";

interface GraphqlHttpContext {
  req?: Request;
  res?: Response;
  extra?: { request?: Request };
}

@Module({
  imports: [
    PrismaModule,
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [PrismaModule],
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => ({
        path: "/graphql",
        typePaths: [schemaPath("api.public")],
        resolvers: publicScalarResolvers,
        introspection: process.env["NODE_ENV"] !== "production",
        playground: false,
        includeStacktraceInErrorResponses: false,
        allowBatchedHttpRequests: false,
        csrfPrevention: true,
        validationRules: publicValidationRules,
        plugins: [apolloCacheControlDisabled()],
        subscriptions: {
          "graphql-ws": {
            onConnect: (context: { extra?: unknown }) => {
              try {
                const extra = context.extra as { request?: Request } | undefined;
                assertSubscriptionOrigin(extra?.request);
                return true;
              } catch {
                return false;
              }
            },
          },
        },
        context: async (ctx: GraphqlHttpContext): Promise<GqlContext> => {
          const req = ctx.req ?? ctx.extra?.request;
          const res = ctx.res ?? (req as (Request & { res?: Response }) | undefined)?.res;
          if (!ctx.req && req) {
            assertSubscriptionOrigin(req);
          }
          const session = req ? await resolveSession(prisma, req) : null;
          return {
            req: req as Request,
            res: res as Response,
            user: session?.user ?? null,
            csrfSecret: session?.csrfSecret ?? null,
            sessionId: session?.sessionId ?? null,
          };
        },
      }),
    }),
  ],
  controllers: [HealthController],
  providers: [
    PubSub,
    MonitorsService,
    SchedulerService,
    OutboxService,
    RetentionService,
    RuntimeService,
    PublicResolvers,
    WorkspaceFieldsResolver,
    MonitorFieldsResolver,
    IncidentFieldsResolver,
    NotificationFieldsResolver,
    WorkerFieldsResolver,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes("*");
  }
}

function apolloCacheControlDisabled(): NonNullable<ApolloDriverConfig["plugins"]>[number] {
  return {
    __internal_plugin_id__: "CacheControl",
    __is_disabled_plugin__: true,
  } as NonNullable<ApolloDriverConfig["plugins"]>[number];
}
