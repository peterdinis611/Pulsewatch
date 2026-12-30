import { GraphQLError } from "graphql";
import { Args, Mutation, Query, Resolver } from "@nestjs/graphql";
import { notificationCopy, sendMail } from "./mail";
import { dateTimeScalar, jsonScalar } from "./scalars";

const seen = new Map<string, { status: "SENT"; providerIds: string[] }>();

@Resolver()
export class NotifierResolvers {
  @Query("health")
  health(): { status: string } {
    return { status: "ok" };
  }

  @Mutation("sendNotification")
  async sendNotification(
    @Args("input")
    input: {
      idempotencyKey: string;
      type: string;
      recipients: string[];
      payload: Record<string, unknown>;
    },
  ) {
    return deliver(input.idempotencyKey, input.recipients, notificationCopy(input.type, input.payload ?? {}));
  }

  @Mutation("sendTestEmail")
  async sendTestEmail(
    @Args("input") input: { idempotencyKey: string; recipients: string[]; monitorName: string },
  ) {
    return deliver(
      input.idempotencyKey,
      input.recipients,
      notificationCopy("TEST", { monitorName: input.monitorName }),
    );
  }
}

async function deliver(idempotencyKey: string, recipients: string[], copy: { subject: string; text: string }) {
  if (!idempotencyKey || idempotencyKey.length > 200) {
    throw new GraphQLError("Invalid idempotency key", { extensions: { code: "BAD_USER_INPUT" } });
  }
  const previous = seen.get(idempotencyKey);
  if (previous) {
    return { status: "DUPLICATE", idempotencyKey, providerIds: previous.providerIds };
  }
  try {
    const sent = await sendMail({ recipients, ...copy });
    seen.set(idempotencyKey, { status: "SENT", providerIds: sent.providerIds });
    return { status: "SENT", idempotencyKey, providerIds: sent.providerIds };
  } catch (error) {
    const message = error instanceof Error ? error.message : "SMTP delivery failed";
    throw new GraphQLError(message, { extensions: { code: "FAILED_PRECONDITION" } });
  }
}

export const notifierScalarResolvers = {
  DateTime: dateTimeScalar,
  JSON: jsonScalar,
};
