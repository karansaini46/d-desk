import { type NextFunction, type Request, type Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { PrismaClient, User } from "./generated/prisma/client.ts";

export type AuthenticatedUser = Pick<User, "id" | "email" | "name">;

type AccessTokenPayload = JwtPayload & {
  sub: string;
  email?: string;
};

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} must be set before using auth middleware.`);
  }

  return value;
}

function sanitizeUser(
  user: Pick<User, "id" | "email" | "name">
): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
  };
}

export function extractBearerToken(
  authorizationHeader: string | undefined
): string | null {
  if (!authorizationHeader) {
    return null;
  }

  const [scheme, token] = authorizationHeader.split(" ");

  if (scheme !== "Bearer" || !token?.trim()) {
    return null;
  }

  return token;
}

function isAccessTokenPayload(
  payload: string | JwtPayload
): payload is AccessTokenPayload {
  return typeof payload !== "string" && typeof payload.sub === "string";
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

export async function authenticateAccessToken(
  prisma: PrismaClient,
  token: string
): Promise<AuthenticatedUser | null> {
  const payload = jwt.verify(token, getRequiredEnv("JWT_ACCESS_SECRET"));

  if (!isAccessTokenPayload(payload)) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
  });

  return user ? sanitizeUser(user) : null;
}

export async function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(request.get("authorization"));

  if (!token) {
    sendUnauthorized(response);
    return;
  }

  try {
    const user = await authenticateAccessToken(getPrisma(request), token);

    if (!user) {
      sendUnauthorized(response);
      return;
    }

    request.user = user;
    next();
  } catch {
    sendUnauthorized(response);
  }
}
