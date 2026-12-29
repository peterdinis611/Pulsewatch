import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { SchedulerService } from "./scheduler.service";
import { logger } from "./logger";

@Injectable()
export class RuntimeService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly scheduler: SchedulerService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.scheduler.tick().catch((error: unknown) => {
        logger.error({ err: error }, "scheduler tick failed");
      });
    }, 5000);
    void this.scheduler.tick();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }
}
