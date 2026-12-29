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
  if (trustProxyEnabled()) {
    return req.ip ?? req.socket.remoteAddress ?? "unknown";
  }
  return req.socket.remoteAddress ?? "unknown";
}

export function trustProxyEnabled(): boolean {
  const raw = process.env["TRUST_PROXY"]?.trim();
  return Boolean(raw && raw !== "false" && raw !== "0");
}

export function allowedOrigins(): string[] {
  const extra = process.env["PUBLIC_WEB_ORIGIN"]
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    ...(extra ?? []),
  ];
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) {
    return false;
  }
  return allowedOrigins().includes(origin);
}

export function normalizeEmail(raw: string): string | null {
  const normalized = raw.normalize("NFKC").trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 254) {
    return null;
  }
  for (const char of normalized) {
    const code = char.charCodeAt(0);
    if (code < 33 || code > 126) {
      return null;
    }
  }
  const at = normalized.indexOf("@");
  if (at < 1 || at !== normalized.lastIndexOf("@") || at === normalized.length - 1) {
    return null;
  }
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (!local || !domain.includes(".") || domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) {
    return null;
  }
  return normalized;
}

export function normalizeDisplayName(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .trim()
    .replace(/\s+/g, " ");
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
