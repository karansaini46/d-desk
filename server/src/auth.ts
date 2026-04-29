import bcrypt from "bcrypt";
import { Router, type Request, type Response } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import { requireAuth } from "./auth-middleware.ts";
import type { PrismaClient, User } from "./generated/prisma/client.ts";

type AuthRequestBody = {
  email?: unknown;
  name?: unknown;
  password?: unknown;
};

type AuthUser = Pick<User, "id" | "email" | "name" | "passwordHash">;

const DEFAULT_ACCESS_TOKEN_TTL: NonNullable<SignOptions["expiresIn"]> = "15m";
const DEFAULT_REFRESH_TOKEN_TTL: NonNullable<SignOptions["expiresIn"]> = "7d";
const DEFAULT_BCRYPT_SALT_ROUNDS = 12;

const authRouter = Router();

authRouter.post("/register", register);
authRouter.post("/login", login);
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

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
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

function createTokenPair(user: AuthUser): {
  accessToken: string;
  refreshToken: string;
} {
  const payload = {
    sub: user.id,
    email: user.email,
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

  return {
    accessToken,
    refreshToken,
  };
}

function sendInvalidPayload(response: Response): void {
  response
    .status(400)
    .json({ error: "name, email, and password are required." });
}

function sendInvalidCredentials(response: Response): void {
  response.status(401).json({ error: "Invalid email or password." });
}

export async function register(
  request: Request,
  response: Response
): Promise<void> {
  const body = request.body as AuthRequestBody;

  if (
    !isNonEmptyString(body?.name) ||
    !isNonEmptyString(body?.email) ||
    !isNonEmptyString(body?.password)
  ) {
    sendInvalidPayload(response);
    return;
  }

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

    response.status(201).json({
      user: sanitizeUser(user),
      tokens: createTokenPair(user),
    });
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

    response.status(500).json({ error: "Unable to register user." });
  }
}

export async function login(
  request: Request,
  response: Response
): Promise<void> {
  const body = request.body as AuthRequestBody;

  if (!isNonEmptyString(body?.email) || !isNonEmptyString(body?.password)) {
    response.status(400).json({ error: "email and password are required." });
    return;
  }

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

    response.status(200).json({
      user: sanitizeUser(user),
      tokens: createTokenPair(user),
    });
  } catch {
    response.status(500).json({ error: "Unable to log in." });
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
