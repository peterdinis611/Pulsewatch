import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const DEV_SERVICE_TOKEN = "dev-service-token";
const DEV_ENCRYPTION_KEY = "pulsewatch-dev-encryption-key-32b";

export function safeEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

export function isProduction(): boolean {
  return process.env["NODE_ENV"] === "production";
}

export function assertRuntimeSecrets(): void {
  if (!isProduction()) {
    return;
  }
  const serviceToken = process.env["SERVICE_TOKEN"];
  const encryptionKey = process.env["ENCRYPTION_KEY"];
  if (!serviceToken || serviceToken === DEV_SERVICE_TOKEN || serviceToken.length < 24) {
    throw new Error("SERVICE_TOKEN must be set to a unique value in production");
  }
  if (!encryptionKey || encryptionKey === DEV_ENCRYPTION_KEY || encryptionKey.length < 24) {
    throw new Error("ENCRYPTION_KEY must be set to a unique value in production");
  }
}

export function expectedServiceToken(): string {
  return process.env["SERVICE_TOKEN"] ?? DEV_SERVICE_TOKEN;
}

export function registrationOpen(userCount: number): boolean {
  if (process.env["ALLOW_OPEN_REGISTER"] === "true") {
    return true;
  }
  return userCount === 0;
}

export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  if (isProduction()) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
}

export function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? "unknown";
}

export function clientAgent(req: Request): string | null {
  const value = req.header("user-agent")?.trim();
  if (!value) {
    return null;
  }
  return value.slice(0, 240);
}

export function assertPasswordShape(password: string): void {
  if (password.length < 10 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error("PASSWORD_SHAPE");
  }
}
