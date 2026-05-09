import bcrypt from "bcrypt";
import { createHash, randomUUID } from "node:crypto";
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.ts";
import type { PrismaClient, User } from "./generated/prisma/client.ts";
import { validateBody } from "./middleware/validate-body.ts";

type AuthUser = Pick<User, "id" | "email" | "name" | "passwordHash">;
type RefreshTokenPayload = JwtPayload & {
  sub: string;
  email?: string;
};
type RefreshTokenStore = {
  refreshToken: {
    create(args: {
      data: {
        userId: string;
        tokenHash: string;
        expiresAt: Date;
      };
    }): Promise<unknown>;
  };
};

const DEFAULT_ACCESS_TOKEN_TTL: NonNullable<SignOptions["expiresIn"]> = "15m";
const DEFAULT_REFRESH_TOKEN_TTL: NonNullable<SignOptions["expiresIn"]> = "7d";
const DEFAULT_BCRYPT_SALT_ROUNDS = 12;
const REFRESH_TOKEN_COOKIE_NAME = "refresh_token";

const nonEmptyString = (message: string) =>
  z.string().refine((value) => value.trim().length > 0, { message });

const registerBodySchema = z.object({
  name: z.string("name is required.").trim().min(1, "name is required."),
  email: z.string("email is required.").trim().min(1, "email is required."),
  password: nonEmptyString("password is required."),
});
const loginBodySchema = z.object({
  email: z.string("email is required.").trim().min(1, "email is required."),
  password: nonEmptyString("password is required."),
});
const emptyBodySchema = z.object({}).strict();

type RegisterRequestBody = z.infer<typeof registerBodySchema>;
type LoginRequestBody = z.infer<typeof loginBodySchema>;

const authRouter = Router();

authRouter.post("/register", validateBody(registerBodySchema), register);
authRouter.post("/login", validateBody(loginBodySchema), login);
authRouter.post("/refresh", validateBody(emptyBodySchema), refresh);
authRouter.post("/logout", validateBody(emptyBodySchema), logout);
authRouter.get("/me", requireAuth, getCurrentUser);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} must be set before using auth endpoints.`);
  }

  return value;
}

function getExpiresIn(
  name: string,
  fallback: NonNullable<SignOptions["expiresIn"]>
): NonNullable<SignOptions["expiresIn"]> {
  const value = process.env[name];

  return value && value.trim()
    ? (value as NonNullable<SignOptions["expiresIn"]>)
    : fallback;
}

function getSaltRounds(): number {
  const rawValue = Number(process.env.BCRYPT_SALT_ROUNDS);

  if (Number.isInteger(rawValue) && rawValue > 0) {
    return rawValue;
  }

  return DEFAULT_BCRYPT_SALT_ROUNDS;
}

function getRefreshTokenCookiePath(): string {
  const configuredPath = process.env.REFRESH_TOKEN_COOKIE_PATH?.trim();

  if (configuredPath) {
    return configuredPath;
  }

  return process.env.NODE_ENV === "production" ? "/" : "/auth";
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function sanitizeUser(user: AuthUser): Pick<AuthUser, "id" | "email" | "name"> {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isRefreshTokenPayload(
  payload: string | JwtPayload
): payload is RefreshTokenPayload {
  return typeof payload !== "string" && typeof payload.sub === "string";
}

function getRefreshTokenExpiration(token: string): Date {
  const payload = jwt.decode(token);

  if (
    !payload ||
    typeof payload === "string" ||
    typeof payload.exp !== "number"
  ) {
    throw new Error("Refresh token expiry is unavailable.");
  }

  return new Date(payload.exp * 1000);
}

async function createTokenPair(
  tokenStore: RefreshTokenStore,
  user: AuthUser
): Promise<{
  accessToken: string;
  refreshToken: string;
}> {
  const payload = {
    sub: user.id,
    email: user.email,
    jti: randomUUID(),
  };

  const accessToken = jwt.sign(payload, getRequiredEnv("JWT_ACCESS_SECRET"), {
    expiresIn: getExpiresIn("JWT_ACCESS_EXPIRES_IN", DEFAULT_ACCESS_TOKEN_TTL),
  });
  const refreshToken = jwt.sign(payload, getRequiredEnv("JWT_REFRESH_SECRET"), {
    expiresIn: getExpiresIn(
      "JWT_REFRESH_EXPIRES_IN",
      DEFAULT_REFRESH_TOKEN_TTL
    ),
  });

  await tokenStore.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: getRefreshTokenExpiration(refreshToken),
    },
  });

  return {
    accessToken,
    refreshToken,
  };
}

function sendInvalidCredentials(response: Response): void {
  response.status(401).json({ error: "Invalid email or password." });
}

function sendForbidden(response: Response): void {
  response.status(403).json({ error: "Forbidden." });
}

function setRefreshTokenCookie(response: Response, refreshToken: string): void {
  const isProduction = process.env.NODE_ENV === "production";

  response.cookie(REFRESH_TOKEN_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: isProduction ? "none" : "lax",
    secure: isProduction,
    path: getRefreshTokenCookiePath(),
    expires: getRefreshTokenExpiration(refreshToken),
  });
}

function clearRefreshTokenCookie(response: Response): void {
  const isProduction = process.env.NODE_ENV === "production";

  response.clearCookie(REFRESH_TOKEN_COOKIE_NAME, {
    httpOnly: true,
    sameSite: isProduction ? "none" : "lax",
    secure: isProduction,
    path: getRefreshTokenCookiePath(),
  });
}

function getRefreshTokenCookie(request: Request): string | null {
  const cookieHeader = request.get("cookie");

  if (!cookieHeader) {
    return null;
  }

  for (const cookie of cookieHeader.split(";")) {
    const [rawName, ...rawValue] = cookie.trim().split("=");

    if (rawName === REFRESH_TOKEN_COOKIE_NAME) {
      const value = rawValue.join("=");

      return value ? decodeURIComponent(value) : null;
    }
  }

  return null;
}

async function sendAuthSuccess(
  response: Response,
  statusCode: number,
  tokenStore: RefreshTokenStore,
  user: AuthUser
): Promise<void> {
  const tokens = await createTokenPair(tokenStore, user);

  setRefreshTokenCookie(response, tokens.refreshToken);
  response.status(statusCode).json({
    user: sanitizeUser(user),
    tokens: {
      accessToken: tokens.accessToken,
    },
  });
}

export async function register(
  request: Request,
  response: Response,
  next?: NextFunction
): Promise<void> {
  const body = request.body as RegisterRequestBody;
  const prisma = getPrisma(request);
  const email = normalizeEmail(body.email);
  const name = body.name.trim();
  const password = body.password;

  try {
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      response
        .status(409)
        .json({ error: "A user with that email already exists." });
      return;
    }

    const passwordHash = await bcrypt.hash(password, getSaltRounds());
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
      },
    });

    await sendAuthSuccess(response, 201, prisma, user);
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "";

    if (code === "P2002") {
      response
        .status(409)
        .json({ error: "A user with that email already exists." });
      return;
    }

    if (next) {
      next(error);
      return;
    }

    response.status(500).json({
      error:
        error instanceof Error ? error.message : "Unable to register user.",
    });
  }
}

export async function login(
  request: Request,
  response: Response
): Promise<void> {
  const body = request.body as LoginRequestBody;
  const prisma = getPrisma(request);
  const email = normalizeEmail(body.email);
  const password = body.password;

  try {
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user?.passwordHash) {
      sendInvalidCredentials(response);
      return;
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      sendInvalidCredentials(response);
      return;
    }

    await sendAuthSuccess(response, 200, prisma, user);
  } catch {
    response.status(500).json({ error: "Unable to log in." });
  }
}

export async function refresh(
  request: Request,
  response: Response
): Promise<void> {
  const refreshToken = getRefreshTokenCookie(request);

  if (!refreshToken) {
    sendForbidden(response);
    return;
  }
  let payload: string | JwtPayload;

  try {
    payload = jwt.verify(refreshToken, getRequiredEnv("JWT_REFRESH_SECRET"));
  } catch {
    sendForbidden(response);
    return;
  }

  if (!isRefreshTokenPayload(payload)) {
    sendForbidden(response);
    return;
  }

  const prisma = getPrisma(request);
  const tokenHash = hashToken(refreshToken);

  try {
    const tokensAndUser = await prisma.$transaction(async (tx) => {
      const storedToken = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (
        !storedToken ||
        storedToken.userId !== payload.sub ||
        storedToken.revokedAt ||
        storedToken.expiresAt <= new Date()
      ) {
        return null;
      }

      const revokeResult = await tx.refreshToken.updateMany({
        where: {
          id: storedToken.id,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      if (revokeResult.count !== 1) {
        return null;
      }

      return {
        tokens: await createTokenPair(tx, storedToken.user),
        user: storedToken.user,
      };
    });

    if (!tokensAndUser) {
      sendForbidden(response);
      return;
    }

    setRefreshTokenCookie(response, tokensAndUser.tokens.refreshToken);
    response.status(200).json({
      user: sanitizeUser(tokensAndUser.user),
      tokens: {
        accessToken: tokensAndUser.tokens.accessToken,
      },
    });
  } catch {
    response.status(500).json({ error: "Unable to refresh token." });
  }
}

export async function logout(
  request: Request,
  response: Response
): Promise<void> {
  const refreshToken = getRefreshTokenCookie(request);

  try {
    if (refreshToken) {
      await getPrisma(request).refreshToken.updateMany({
        where: {
          tokenHash: hashToken(refreshToken),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    }

    clearRefreshTokenCookie(response);
    response.status(204).send();
  } catch {
    response.status(500).json({ error: "Unable to log out." });
  }
}

export function getCurrentUser(request: Request, response: Response): void {
  if (!request.user) {
    response.status(500).json({ error: "Authenticated user is unavailable." });
    return;
  }

  response.status(200).json({ user: request.user });
}

export default authRouter;
