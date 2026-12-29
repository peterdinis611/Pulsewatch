import { Controller, Get } from "@nestjs/common";
import { liveness, readiness } from "./health";

@Controller()
export class HealthController {
  @Get("health")
  health(): { status: string } {
    return liveness();
  }

  @Get("ready")
  ready(): { status: string } {
    return readiness();
  }
}
