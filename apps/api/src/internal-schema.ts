import { readSchema } from "@pulsewatch/graphql";
import { GraphQLScalarType, Kind, buildSchema } from "graphql";
import { PrismaService } from "./prisma.service";
import { PubSub } from "./pubsub";
import { SchedulerService, type LeaseJobsInput, type ReportCheckResultInput } from "./scheduler.service";

export function createInternalRoot(prisma: PrismaService, scheduler: SchedulerService, pubsub: PubSub) {
  const schema = buildSchema(readSchema("api.internal"));
  const dateTime = schema.getType("DateTime");
  if (dateTime instanceof GraphQLScalarType) {
    dateTime.coerceOutputValue = (value: unknown) => {
      if (value instanceof Date) {
        return value.toISOString();
      }
      if (typeof value === "string") {
        return value;
      }
      throw new TypeError("DateTime must be a Date or ISO string");
    };
    dateTime.coerceInputValue = (value: unknown) => {
      if (typeof value !== "string") {
        throw new TypeError("DateTime must be an ISO string");
      }
      return new Date(value);
    };
    dateTime.coerceInputLiteral = (ast) => {
      if (ast.kind !== Kind.STRING) {
        throw new TypeError("DateTime must be an ISO string");
      }
      return new Date(ast.value);
    };
  }

  const root = {
    health: () => ({ status: "ok" }),
    leaseJobs: (args: { input: LeaseJobsInput }) => scheduler.leaseJobs(args.input),
    reportCheckResult: (args: { input: ReportCheckResultInput }) => scheduler.reportCheckResult(args.input),
    workerHeartbeat: async (args: {
      input: {
        workerInstanceId: string;
        hostname: string;
        version: string;
        maxConcurrent: number;
        inFlight: number;
      };
    }) => {
      const now = new Date();
      const worker = await prisma.client.worker.upsert({
        where: { instanceId: args.input.workerInstanceId },
        create: {
          instanceId: args.input.workerInstanceId,
          hostname: args.input.hostname,
          version: args.input.version,
          maxConcurrent: args.input.maxConcurrent,
          inFlight: args.input.inFlight,
          lastHeartbeatAt: now,
        },
        update: {
          hostname: args.input.hostname,
          version: args.input.version,
          maxConcurrent: args.input.maxConcurrent,
          inFlight: args.input.inFlight,
          lastHeartbeatAt: now,
        },
      });
      const staleMs = Number(process.env["WORKER_STALE_MS"] ?? 180_000);
      pubsub.publish("workerStatusChanged", {
        workerStatusChanged: {
          ...worker,
          alive: Date.now() - worker.lastHeartbeatAt.getTime() <= staleMs,
        },
      });
      return { accepted: true, serverTime: now };
    },
  };
  return { schema, root };
}
