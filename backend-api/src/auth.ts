import { createHash, randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import { prisma } from "./db.js";
import { config } from "./config.js";

export interface AuthenticatedRequest extends Request {
  auth?: { userId: string; role: UserRole };
}

const refreshCookie = "atelier_refresh";
const accessCookie = "atelier_access";
const coupleCookie = "atelier_couple";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const cookieOptions = {
  httpOnly: true,
  secure: config.COOKIE_SECURE === "true" || config.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/auth",
};

export function issueAccessToken(user: { id: string; role: UserRole }): string {
  return jwt.sign({ role: user.role }, config.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: "15m",
    issuer: "atelier-api",
    audience: "atelier-web",
  });
}

export async function establishSession(
  response: Response,
  user: { id: string; role: UserRole },
): Promise<void> {
  const rawToken = randomBytes(48).toString("base64url");
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hash(rawToken),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });
  response.cookie(accessCookie, issueAccessToken(user), {
    ...cookieOptions,
    path: "/api",
    maxAge: 15 * 60 * 1000,
  });
  response.cookie(refreshCookie, rawToken, { ...cookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 });
  response.json({ user });
}

export function authenticate(request: AuthenticatedRequest, response: Response, next: NextFunction): void {
  const header = request.header("authorization");
  const token = request.cookies?.[accessCookie] as string | undefined
    ?? (header?.startsWith("Bearer ") ? header.slice(7) : undefined);
  if (!token) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const payload = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      issuer: "atelier-api",
      audience: "atelier-web",
    }) as JwtPayload;
    if (typeof payload.sub !== "string" || !Object.values(UserRole).includes(payload.role as UserRole)) {
      response.status(401).json({ error: "Invalid access token." });
      return;
    }
    request.auth = { userId: payload.sub, role: payload.role as UserRole };
    next();
  } catch {
    response.status(401).json({ error: "Access token is invalid or expired." });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (request: AuthenticatedRequest, response: Response, next: NextFunction): void => {
    if (!request.auth || !roles.includes(request.auth.role)) {
      response.status(403).json({ error: "You do not have permission to perform this action." });
      return;
    }
    next();
  };
}

export function authenticateCouple(request: AuthenticatedRequest, response: Response, next: NextFunction): void {
  const header = request.header("authorization");
  const token = request.cookies?.[coupleCookie] as string | undefined
    ?? (header?.startsWith("Bearer ") ? header.slice(7) : undefined);
  if (!token) {
    response.status(401).json({ error: "Couple access is required." });
    return;
  }
  try {
    const payload = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      issuer: "atelier-api",
      audience: "atelier-couple",
    }) as JwtPayload;
    if (typeof payload.sub !== "string" || payload.role !== UserRole.COUPLE) {
      response.status(401).json({ error: "Invalid couple access token." });
      return;
    }
    request.auth = { userId: payload.sub, role: UserRole.COUPLE };
    next();
  } catch {
    response.status(401).json({ error: "Couple access token is invalid or expired." });
  }
}

export async function rotateRefreshToken(rawToken: string | undefined, response: Response) {
  if (!rawToken) return null;
  const tokenHash = hash(rawToken);
  const current = await prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: true } });
  if (!current || current.revokedAt || current.expiresAt <= new Date()) {
    response.clearCookie(refreshCookie, cookieOptions);
    return null;
  }
  const nextToken = randomBytes(48).toString("base64url");
  const rotated = await prisma.$transaction(async (transaction) => {
    const claimed = await transaction.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) return false;
    await transaction.refreshToken.create({
      data: {
        userId: current.userId,
        tokenHash: hash(nextToken),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    return true;
  });
  if (!rotated) {
    response.clearCookie(refreshCookie, cookieOptions);
    response.clearCookie(accessCookie, { ...cookieOptions, path: "/api" });
    return null;
  }
  response.cookie(accessCookie, issueAccessToken(current.user), {
    ...cookieOptions,
    path: "/api",
    maxAge: 15 * 60 * 1000,
  });
  response.cookie(refreshCookie, nextToken, { ...cookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 });
  return current.user;
}

export async function revokeRefreshToken(rawToken: string | undefined, response: Response): Promise<void> {
  if (rawToken) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hash(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  response.clearCookie(refreshCookie, cookieOptions);
  response.clearCookie(accessCookie, { ...cookieOptions, path: "/api" });
  response.clearCookie(coupleCookie, { ...cookieOptions, path: "/api/events" });
}