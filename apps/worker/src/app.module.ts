import { Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { runtime } from "./runtime";

@Module({
  controllers: [HealthController],
})
export class AppModule implements OnModuleInit, OnModuleDestroy {
  onModuleInit(): void {
    runtime.start();
  }

  async onModuleDestroy(): Promise<void> {
    await runtime.stop();
  }
}
