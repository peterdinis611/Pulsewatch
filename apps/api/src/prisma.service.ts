import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { createPrismaClient, pingDatabase, type PrismaClient } from "@pulsewatch/db";

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  readonly client: PrismaClient;

  constructor() {
    this.client = createPrismaClient();
  }

  async onModuleInit(): Promise<void> {
    await this.client.$queryRaw`PRAGMA journal_mode=WAL`;
    await this.client.$queryRaw`PRAGMA foreign_keys=ON`;
    await this.client.$queryRaw`PRAGMA busy_timeout=5000`;
  }

  async ping(): Promise<void> {
    await pingDatabase(this.client);
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
