import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { SchedulerService } from "./scheduler.service";
import { OutboxService } from "./outbox.service";
import { logger } from "./logger";

@Injectable()
export class RuntimeService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(SchedulerService) private readonly scheduler: SchedulerService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.scheduler.tick().catch((error: unknown) => {
        logger.error({ err: error }, "scheduler tick failed");
      });
      void this.outbox.dispatch().catch((error: unknown) => {
        logger.error({ err: error }, "outbox dispatch failed");
      });
    }, 60_000);
    void this.scheduler.tick();
    void this.outbox.dispatch();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }
}
