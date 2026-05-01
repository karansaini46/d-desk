import express, { type Request, type Response, type NextFunction } from "express";
import aiRouter from "./routes/ai.routes.ts";
import authRouter from "./auth.ts";
import projectsRouter from "./projects.ts";
import ticketsRouter from "./tickets.ts";
import prisma from "./lib/prisma.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { errorHandler, type ApiError } from "./middleware/error-handler.ts";

export function getHealth(_req: Request, res: Response): void {
  res.status(200).json({ status: "ok" });
}

export function createApp(prismaClient: PrismaClient = prisma) {
  const app = express();

  app.use(express.json());
  app.locals.prisma = prismaClient;
  app.get("/health", getHealth);
  app.use("/ai", aiRouter);
  app.use("/auth", authRouter);
  app.use("/projects", projectsRouter);
  app.use("/projects/:id/tickets", ticketsRouter);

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
