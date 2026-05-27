import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import type { NextFunction, Request, Response } from "express";

import { env } from "../config/env.js";
import { dbGet } from "./prisma.js";

export type AuthRole = "customer" | "admin";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
  createdAt?: string;
  updatedAt?: string;
};

type SessionPayload = {
  sub: string;
  email: string;
  name: string;
  role: AuthRole;
  exp: number;
};

export type AuthedRequest = Request & {
  authUser?: AuthUser;
};

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHash] = storedHash.split(":");

  if (!salt || !expectedHash) {
    return false;
  }

  const actualHash = scryptSync(password, salt, 64).toString("hex");

  return timingSafeEqual(Buffer.from(actualHash, "hex"), Buffer.from(expectedHash, "hex"));
}

function base64UrlEncode(value: string): string {
  return Buffer.from(value).toString("base64url");
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function signPayload(payload: SessionPayload): string {
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = createHmac("sha256", env.AUTH_SECRET).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function verifySignature(token: string): SessionPayload | null {
  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSignature = createHmac("sha256", env.AUTH_SECRET).update(encodedPayload).digest("base64url");

  if (expectedSignature.length !== signature.length) {
    return null;
  }

  if (!timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(signature))) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;

    if (payload.exp < Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function sanitizeUser(user: Record<string, unknown>): AuthUser {
  return {
    id: String(user.id),
    name: String(user.name),
    email: String(user.email),
    role: user.role === "admin" ? "admin" : "customer",
    createdAt: typeof user.createdAt === "string" ? user.createdAt : undefined,
    updatedAt: typeof user.updatedAt === "string" ? user.updatedAt : undefined
  };
}

export function createSessionToken(user: AuthUser): string {
  return signPayload({
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS
  });
}

export function extractBearerToken(req: Request): string | null {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }

  return authorization.slice(7).trim() || null;
}

export async function getUserFromRequest(req: Request): Promise<AuthUser | null> {
  const token = extractBearerToken(req);

  if (!token) {
    return null;
  }

  const payload = verifySignature(token);

  if (!payload) {
    return null;
  }

  const row = await dbGet(
    "SELECT id, nombre AS name, correo AS email, rol AS role, creadoEn AS createdAt, actualizadoEn AS updatedAt FROM Usuario WHERE id = ?",
    [payload.sub]
  );

  if (row) return sanitizeUser(row);

  // fallback: intentar tabla en inglés
  try {
    const rowEn = await dbGet(
      "SELECT id, name AS name, email AS email, role AS role, createdAt AS createdAt, updatedAt AS updatedAt FROM [User] WHERE id = ?",
      [payload.sub]
    );
    return rowEn ? sanitizeUser(rowEn) : null;
  } catch (err) {
    return null;
  }
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await getUserFromRequest(req);

    if (!user) {
      res.status(401).json({ message: "No autenticado" });
      return;
    }

    req.authUser = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: AuthRole[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    await requireAuth(req, res, async (error?: unknown) => {
      if (error) {
        next(error as Error);
        return;
      }

      if (!req.authUser || !roles.includes(req.authUser.role)) {
        res.status(403).json({ message: "No autorizado" });
        return;
      }

      next();
    });
  };
}

export function buildSessionResponse(user: AuthUser) {
  return {
    user,
    token: createSessionToken(user)
  };
}

export function toAuthUser(row: Record<string, unknown>): AuthUser {
  return sanitizeUser(row);
}