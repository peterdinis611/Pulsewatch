import { GraphQLError } from "graphql";
import type { Request, Response } from "express";
import type { User, UserRole } from "@pulsewatch/db";
import { CSRF_HEADER } from "@pulsewatch/shared";
import { PrismaService } from "./prisma.service";
import { hashToken } from "./crypto";
import { clientAgent, clientIp, isAllowedOrigin, isProduction, safeEqual } from "./security";

export const SESSION_COOKIE = "pw_session";
export const CSRF_COOKIE = "pw_csrf";

export interface GqlContext {
  req: Request;
  res: Response;
  user: User | null;
  csrfSecret: string | null;
  sessionId: string | null;
}

export function graphqlError(code: string, message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code } });
}

export async function resolveSession(
  prisma: PrismaService,
  req: Request,
): Promise<{ user: User; csrfSecret: string; sessionId: string } | null> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) {
    return null;
  }
  const session = await prisma.client.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    if (session) {
      await prisma.client.session.delete({ where: { id: session.id } }).catch(() => undefined);
    }
    return null;
  }
  const stale = !session.lastSeenAt || Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000;
  if (stale || !session.userAgent || !session.ip) {
    await prisma.client.session.update({
      where: { id: session.id },
      data: {
        lastSeenAt: new Date(),
        userAgent: session.userAgent ?? clientAgent(req),
        ip: session.ip ?? clientIp(req),
      },
    });
  }
  if (!session.user.lastLoginAt) {
    const updated = await prisma.client.user.update({
      where: { id: session.user.id },
      data: { lastLoginAt: session.createdAt },
    });
    return { user: updated, csrfSecret: session.csrfSecret, sessionId: session.id };
  }
  return { user: session.user, csrfSecret: session.csrfSecret, sessionId: session.id };
}

export function requireUser(ctx: GqlContext): User {
  if (!ctx.user) {
    throw graphqlError("UNAUTHENTICATED", "Authentication is required");
  }
  return ctx.user;
}

export function requireAdmin(ctx: GqlContext): User {
  const user = requireUser(ctx);
  if (user.role !== "ADMIN") {
    throw graphqlError("FORBIDDEN", "Admin role is required");
  }
  return user;
}

export function requireCsrf(ctx: GqlContext): void {
  const header = ctx.req.header(CSRF_HEADER);
  if (!ctx.csrfSecret || !header || !safeEqual(header, ctx.csrfSecret)) {
    throw graphqlError("FORBIDDEN", "CSRF token is missing or invalid");
  }
}

export function setSessionCookie(
  res: Response,
  token: string,
  csrfSecret: string,
  expiresAt: Date,
): void {
  const secure = isProduction();
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: expiresAt,
  });
  res.cookie(CSRF_COOKIE, csrfSecret, {
    httpOnly: false,
    sameSite: "lax",
    secure,
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response): void {
  const secure = isProduction();
  res.clearCookie(SESSION_COOKIE, { path: "/", sameSite: "lax", secure, httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { path: "/", sameSite: "lax", secure, httpOnly: false });
}

export function readCookie(req: Request, name: string): string | undefined {
  const parsed = req.cookies?.[name];
  if (typeof parsed === "string" && parsed.length > 0) {
    return parsed;
  }
  const header = req.headers.cookie;
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function assertSubscriptionOrigin(req: Request | undefined): void {
  const raw = req?.headers?.origin;
  const origin = Array.isArray(raw) ? raw[0] : raw;
  if (!isAllowedOrigin(origin)) {
    throw graphqlError("FORBIDDEN", "WebSocket origin is not allowed");
  }
}

export function publicUser(user: User): {
  id: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  onboardingCompleted: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
} {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    onboardingCompleted: user.onboardingCompletedAt != null,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}
