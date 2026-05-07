import { Router, type Request, type Response } from "express";
import { requireAuth } from "./auth-middleware.ts";
import type { PrismaClient, User } from "./generated/prisma/client.ts";

const usersRouter = Router();

usersRouter.use(requireAuth);
usersRouter.get("/", listUsers);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

function serializeUser(user: Pick<User, "id" | "email" | "name">) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
  };
}

export async function listUsers(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const users = await getPrisma(request).user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  response.status(200).json({ users: users.map(serializeUser) });
}

export default usersRouter;
