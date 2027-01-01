import { Controller, Headers, Post, UnauthorizedException } from "@nestjs/common";
import { SERVICE_TOKEN_HEADER } from "@pulsewatch/shared";
import { createHash, timingSafeEqual } from "node:crypto";
import { runtime } from "./runtime";

@Controller()
export class WakeController {
  @Post("internal/wake")
  wake(@Headers(SERVICE_TOKEN_HEADER) token: string | undefined): { ok: true } {
    const expected = process.env["SERVICE_TOKEN"] ?? "dev-service-token";
    if (!token || !safeEqual(token, expected)) {
      throw new UnauthorizedException();
    }
    runtime.requestWake();
    return { ok: true };
  }
}

function safeEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}
