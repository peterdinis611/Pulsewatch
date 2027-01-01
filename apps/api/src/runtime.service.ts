import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { SchedulerService } from "./scheduler.service";
import { OutboxService } from "./outbox.service";
import { RetentionService } from "./retention.service";
import { logger } from "./logger";

const RETENTION_EVERY_MS = 60 * 60 * 1000;

@Injectable()
export class RuntimeService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private lastRetentionAt = 0;

  constructor(
    @Inject(SchedulerService) private readonly scheduler: SchedulerService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(RetentionService) private readonly retention: RetentionService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.scheduler.tick().catch((error: unknown) => {
        logger.error({ err: error }, "scheduler tick failed");
      });
      void this.outbox.dispatch().catch((error: unknown) => {
        logger.error({ err: error }, "outbox dispatch failed");
      });
      this.runRetention();
    }, 60_000);
    void this.scheduler.tick();
    void this.outbox.dispatch();
    this.runRetention(true);
  }

  private runRetention(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastRetentionAt < RETENTION_EVERY_MS) {
      return;
    }
    this.lastRetentionAt = now;
    void this.retention.apply().catch((error: unknown) => {
      logger.error({ err: error }, "retention job failed");
    });
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }
}
