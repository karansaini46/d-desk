import { Router, type Request, type Response } from "express";
import { requireAuth } from "./auth-middleware.ts";
import type { Notification, PrismaClient } from "./generated/prisma/client.ts";

const notificationsRouter = Router();

notificationsRouter.use(requireAuth);
notificationsRouter.get("/", listNotifications);
notificationsRouter.patch("/read-all", markAllNotificationsRead);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

function serializeNotification(notification: Notification) {
  return {
    id: notification.id,
    action: notification.action,
    projectName: notification.projectName,
    projectId: notification.projectId,
    ticketId: notification.ticketId,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}

export async function listNotifications(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const notifications = await getPrisma(request).notification.findMany({
    where: {
      userId: request.user.id,
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 30,
  });

  response
    .status(200)
    .json({ notifications: notifications.map(serializeNotification) });
}

export async function markAllNotificationsRead(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  await getPrisma(request).notification.updateMany({
    where: {
      userId: request.user.id,
      readAt: null,
    },
    data: {
      readAt: new Date(),
    },
  });

  response.status(204).send();
}

export default notificationsRouter;
