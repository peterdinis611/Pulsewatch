import { GraphQLError } from "graphql";
import { Mutation, Query, Resolver } from "@nestjs/graphql";
import { dateTimeScalar, jsonScalar } from "./scalars";

function notReady(): never {
  throw new GraphQLError("SMTP delivery is wired in the notifier runtime", {
    extensions: { code: "FAILED_PRECONDITION" },
  });
}

@Resolver()
export class NotifierResolvers {
  @Query("health")
  health(): { status: string } {
    return { status: "ok" };
  }

  @Mutation("sendNotification")
  sendNotification(): never {
    notReady();
  }

  @Mutation("sendTestEmail")
  sendTestEmail(): never {
    notReady();
  }
}

export const notifierScalarResolvers = {
  DateTime: dateTimeScalar,
  JSON: jsonScalar,
};
