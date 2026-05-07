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

function getAllowedOrigins(): string[] {
  const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configuredOrigins?.length) {
    return configuredOrigins;
  }

  return process.env.NODE_ENV === "production"
    ? []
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
