import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { liveness, readiness } from "./health";
import { PrismaService } from "./prisma.service";

@Controller()
export class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get("health")
  health(): { status: string } {
    return liveness();
  }

  @Get("ready")
  async ready(): Promise<{ status: string }> {
    try {
      await this.prisma.ping();
      return readiness();
    } catch {
      throw new ServiceUnavailableException({ status: "not_ready" });
    }
  }
}
