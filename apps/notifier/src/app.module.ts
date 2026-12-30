import { Module } from "@nestjs/common";
import { GraphQLModule } from "@nestjs/graphql";
import { ApolloDriver, type ApolloDriverConfig } from "@nestjs/apollo";
import { schemaPath } from "@pulsewatch/graphql";
import { HealthController } from "./health.controller";
import { NotifierResolvers, notifierScalarResolvers } from "./notifier.resolvers";

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      path: "/graphql",
      typePaths: [schemaPath("notifier")],
      resolvers: notifierScalarResolvers,
      plugins: [apolloCacheControlDisabled()],
    }),
  ],
  controllers: [HealthController],
  providers: [NotifierResolvers],
})
export class AppModule {}

function apolloCacheControlDisabled(): NonNullable<ApolloDriverConfig["plugins"]>[number] {
  return {
    __internal_plugin_id__: "CacheControl",
    __is_disabled_plugin__: true,
  } as NonNullable<ApolloDriverConfig["plugins"]>[number];
}
