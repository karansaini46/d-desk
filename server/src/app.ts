import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import aiRouter from "./routes/ai.routes.ts";
import authRouter from "./auth.ts";
import chatRouter from "./chat.ts";
import notificationsRouter from "./notifications.ts";
import projectsRouter from "./projects.ts";
import { invitesRouter, projectTeamRouter } from "./team.ts";
import ticketsRouter from "./tickets.ts";
import usersRouter from "./users.ts";
import workspaceTicketsRouter from "./workspace-tickets.ts";
import prisma from "./lib/prisma.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { errorHandler, type ApiError } from "./middleware/error-handler.ts";

export function getHealth(_req: Request, res: Response): void {
  res.status(200).json({ status: "ok" });
}

const REQUIRED_AUTH_SCHEMA_COLUMNS = [
  { tableName: "User", columnName: "id" },
  { tableName: "User", columnName: "passwordHash" },
  { tableName: "RefreshToken", columnName: "id" },
  { tableName: "RefreshToken", columnName: "tokenHash" },
] as const;

type AuthSchemaColumn = (typeof REQUIRED_AUTH_SCHEMA_COLUMNS)[number];

type AuthSchemaColumnRow = {
  tableName: string;
  columnName: string;
};

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function formatAuthSchemaColumn(column: AuthSchemaColumn): string {
  return `${column.tableName}.${column.columnName}`;
}

async function getMissingAuthSchemaColumns(
  prismaClient: PrismaClient
): Promise<string[]> {
  const rows = await prismaClient.$queryRawUnsafe<AuthSchemaColumnRow[]>(`
    SELECT table_name AS "tableName", column_name AS "columnName"
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND (
        (table_name = 'User' AND column_name IN ('id', 'passwordHash'))
        OR (table_name = 'RefreshToken' AND column_name IN ('id', 'tokenHash'))
      )
  `);
  const existingColumns = new Set(
    rows.map((row) => `${row.tableName}.${row.columnName}`)
  );

  return REQUIRED_AUTH_SCHEMA_COLUMNS.map(formatAuthSchemaColumn).filter(
    (column) => !existingColumns.has(column)
  );
}

export async function getReadiness(req: Request, res: Response): Promise<void> {
  try {
    const missingSchema = await getMissingAuthSchemaColumns(getPrisma(req));

    if (missingSchema.length) {
      res.status(503).json({
        status: "unavailable",
        error: "Database schema is not ready.",
        missingSchema,
      });
      return;
    }

    res.status(200).json({ status: "ready" });
  } catch {
    res.status(503).json({
      status: "unavailable",
      error: "Database readiness check failed.",
    });
  }
}

function getAllowedOrigins(): string[] {
  const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configuredOrigins?.length) {
    return configuredOrigins;
  }

  return process.env.NODE_ENV === "production"
    ? [process.env.CLIENT_URL || "https://karansaini46-d-desk.vercel.app"]
    : ["http://localhost:5173", "http://127.0.0.1:5173"];
}

function applyCorsHeaders(request: Request, response: Response): void {
  const origin = request.get("origin");

  if (!origin || !getAllowedOrigins().includes(origin)) {
    return;
  }

  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Access-Control-Allow-Credentials", "true");
  response.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type"
  );
  response.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PATCH, DELETE, OPTIONS"
  );
  response.vary("Origin");
}

export function createApp(prismaClient: PrismaClient = prisma) {
  const app = express();

  app.use((request: Request, response: Response, next: NextFunction) => {
    applyCorsHeaders(request, response);

    if (request.method === "OPTIONS") {
      response.status(204).send();
      return;
    }

    next();
  });
  app.use(express.json());
  app.locals.prisma = prismaClient;
  app.get("/health", getHealth);
  app.get("/ready", getReadiness);
  app.use("/ai", aiRouter);
  app.use("/auth", authRouter);
  app.use("/invites", invitesRouter);
  app.use("/notifications", notificationsRouter);
  app.use("/projects", projectsRouter);
  app.use("/projects/:projectId/chat", chatRouter);
  app.use("/projects/:projectId/team", projectTeamRouter);
  app.use("/projects/:id/tickets", ticketsRouter);
  app.use("/tickets", workspaceTicketsRouter);
  app.use("/users", usersRouter);

  // 404 handler for undefined routes
  app.use((_req: Request, _res: Response, next: NextFunction) => {
    const error = new Error("Route not found") as ApiError;
    error.statusCode = 404;
    next(error);
  });

  // Global error handler
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
