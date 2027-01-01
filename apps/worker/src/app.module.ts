import { Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { runtime } from "./runtime";
import { WakeController } from "./wake.controller";

@Module({
  controllers: [HealthController, WakeController],
})
export class AppModule implements OnModuleInit, OnModuleDestroy {
  onModuleInit(): void {
    runtime.start();
  }

  async onModuleDestroy(): Promise<void> {
    await runtime.stop();
  }
}
