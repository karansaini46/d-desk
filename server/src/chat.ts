import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.ts";
import type {
  PrismaClient,
  ProjectChatMessage,
  User,
} from "./generated/prisma/client.ts";
import { validateBody } from "./middleware/validate-body.ts";
import { findAccessibleProject } from "./project-access.ts";
import { emitChatMessageCreated, type BoardSocketServer } from "./socket.ts";

type ChatMessageWithUser = ProjectChatMessage & {
  user: Pick<User, "id" | "email" | "name">;
};

const chatMessageBodySchema = z.object({
  message: z
    .string("message is required.")
    .trim()
    .min(1, "message is required.")
    .max(2000, "message must be 2,000 characters or fewer."),
});

type ChatMessageRequestBody = z.infer<typeof chatMessageBodySchema>;

const chatRouter = Router({ mergeParams: true });

chatRouter.use(requireAuth);
chatRouter.get("/", listChatMessages);
chatRouter.post("/", validateBody(chatMessageBodySchema), createChatMessage);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function getSocketServer(request: Request): BoardSocketServer | undefined {
  return request.app.locals.socketServer as BoardSocketServer | undefined;
}

function getRouteParam(value: string | string[] | undefined): string | null {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  return value;
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

function sendNotFound(response: Response): void {
  response.status(404).json({ error: "Not found." });
}

function serializeChatMessage(message: ChatMessageWithUser) {
  return {
    id: message.id,
    projectId: message.projectId,
    message: message.message,
    author: {
      id: message.user.id,
      email: message.user.email,
      name: message.user.name,
    },
    createdAt: message.createdAt,
  };
}

export async function listChatMessages(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const projectId = getRouteParam(request.params.projectId);

  if (!projectId) {
    sendNotFound(response);
    return;
  }

  const prisma = getPrisma(request);
  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

  if (!project) {
    sendNotFound(response);
    return;
  }

  const messages = await prisma.projectChatMessage.findMany({
    where: {
      projectId: project.id,
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
    },
    orderBy: {
      createdAt: "asc",
    },
    take: 100,
  });

  response.status(200).json({
    messages: messages.map(serializeChatMessage),
  });
}

export async function createChatMessage(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const projectId = getRouteParam(request.params.projectId);

  if (!projectId) {
    sendNotFound(response);
    return;
  }

  const prisma = getPrisma(request);
  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

  if (!project) {
    sendNotFound(response);
    return;
  }

  const body = request.body as ChatMessageRequestBody;
  const message = await prisma.projectChatMessage.create({
    data: {
      projectId: project.id,
      userId: request.user.id,
      message: body.message.trim(),
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
    },
  });
  const serializedMessage = serializeChatMessage(message);

  emitChatMessageCreated(getSocketServer(request), {
    projectId: project.id,
    message: serializedMessage,
  });

  response.status(201).json({ message: serializedMessage });
}

export default chatRouter;
