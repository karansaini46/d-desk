import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import {
  authenticateAccessToken,
  extractBearerToken,
  type AuthenticatedUser,
} from "./auth-middleware.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { getProjectAccessWhere } from "./project-access.ts";

export type TicketEventPayload = {
  id: string;
  ticketNumber: number;
  ticketKey: string;
  title: string;
  description: string | null;
  acceptanceCriteria: string[];
  completedAcceptanceCriteria: string[];
  labels: string[];
  dueDate: Date | null;
  status: "todo" | "in-progress" | "done" | "cancelled";
  priority: "low" | "medium" | "high" | "urgent";
  projectId: string;
  assigneeId: string | null;
  assignee: AuthenticatedUser | null;
  activities: Array<{
    id: string;
    message: string;
    createdAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
};

export type ProjectEventPayload = {
  id: string;
  name: string;
  description: string | null;
  updatedAt: Date;
};

export type NotificationEventPayload = {
  id: string;
  action: string;
  projectName: string;
  projectId: string | null;
  ticketId: string | null;
  readAt: Date | null;
  createdAt: Date;
};

export type ChatMessageEventPayload = {
  id: string;
  projectId: string;
  message: string;
  author: AuthenticatedUser;
  createdAt: Date;
};

export type ProjectTeamEventPayload = {
  owner: AuthenticatedUser;
  members: Array<{
    id: string;
    user: AuthenticatedUser;
    createdAt: Date;
  }>;
  invitations: Array<{
    id: string;
    email: string;
    invitedBy: AuthenticatedUser;
    expiresAt: Date;
    createdAt: Date;
  }>;
};

type ServerToClientEvents = {
  connected: (payload: { user: AuthenticatedUser }) => void;
  "ticket:created": (payload: {
    projectId: string;
    ticket: TicketEventPayload;
  }) => void;
  "ticket:updated": (payload: {
    projectId: string;
    ticket: TicketEventPayload;
  }) => void;
  "ticket:deleted": (payload: { projectId: string; ticketId: string }) => void;
  "project:updated": (payload: { project: ProjectEventPayload }) => void;
  "notification:created": (payload: {
    notification: NotificationEventPayload;
  }) => void;
  "chat:message-created": (payload: {
    projectId: string;
    message: ChatMessageEventPayload;
  }) => void;
  "project:team-updated": (payload: {
    projectId: string;
    team: ProjectTeamEventPayload;
  }) => void;
};

type ClientToServerEvents = {
  "project:join": (
    payload: { projectId: string },
    acknowledge?: (payload: { ok: boolean; error?: string }) => void
  ) => void;
  "project:leave": (
    payload: { projectId: string },
    acknowledge?: (payload: { ok: boolean; error?: string }) => void
  ) => void;
};

type SocketData = {
  user: AuthenticatedUser;
};

export type BoardSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  never,
  SocketData
>;

function getQueryToken(value: string | string[] | undefined): string | null {
  if (typeof value === "string" && value.trim()) {
    return value;
  }

  if (Array.isArray(value)) {
    const token = value.find((item) => item.trim());

    return token ?? null;
  }

  return null;
}

function getAuthToken(value: unknown): string | null {
  if (
    value &&
    typeof value === "object" &&
    "token" in value &&
    typeof value.token === "string" &&
    value.token.trim()
  ) {
    return value.token;
  }

  return null;
}

function getHandshakeToken(
  authorizationHeader: string | undefined,
  query: Record<string, string | string[] | undefined>,
  auth: unknown
): string | null {
  return (
    extractBearerToken(authorizationHeader) ??
    getAuthToken(auth) ??
    getQueryToken(query.token) ??
    getQueryToken(query.accessToken)
  );
}

function getProjectRoom(projectId: string): string {
  return `project:${projectId}`;
}

function getUserRoom(userId: string): string {
  return `user:${userId}`;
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

async function canAccessProject(
  prisma: PrismaClient,
  projectId: string,
  userId: string
): Promise<boolean> {
  const project = await prisma.project.findFirst({
    where: getProjectAccessWhere(projectId, userId),
  });

  return Boolean(project);
}

export function emitTicketCreated(
  socketServer: BoardSocketServer | undefined,
  payload: { projectId: string; ticket: TicketEventPayload }
): void {
  socketServer
    ?.to(getProjectRoom(payload.projectId))
    .emit("ticket:created", payload);
}

export function emitTicketUpdated(
  socketServer: BoardSocketServer | undefined,
  payload: { projectId: string; ticket: TicketEventPayload }
): void {
  socketServer
    ?.to(getProjectRoom(payload.projectId))
    .emit("ticket:updated", payload);
}

export function emitTicketDeleted(
  socketServer: BoardSocketServer | undefined,
  payload: { projectId: string; ticketId: string }
): void {
  socketServer
    ?.to(getProjectRoom(payload.projectId))
    .emit("ticket:deleted", payload);
}

export function emitProjectUpdated(
  socketServer: BoardSocketServer | undefined,
  payload: { ownerId: string; project: ProjectEventPayload }
): void {
  socketServer?.to(getUserRoom(payload.ownerId)).emit("project:updated", {
    project: payload.project,
  });
}

export function emitNotificationCreated(
  socketServer: BoardSocketServer | undefined,
  payload: { userId: string; notification: NotificationEventPayload }
): void {
  socketServer
    ?.to(getUserRoom(payload.userId))
    .emit("notification:created", { notification: payload.notification });
}

export function emitChatMessageCreated(
  socketServer: BoardSocketServer | undefined,
  payload: { projectId: string; message: ChatMessageEventPayload }
): void {
  socketServer
    ?.to(getProjectRoom(payload.projectId))
    .emit("chat:message-created", payload);
}

export function emitProjectTeamUpdated(
  socketServer: BoardSocketServer | undefined,
  payload: { projectId: string; team: ProjectTeamEventPayload }
): void {
  socketServer
    ?.to(getProjectRoom(payload.projectId))
    .emit("project:team-updated", payload);
}

export function createSocketServer(
  httpServer: HttpServer,
  prisma: PrismaClient
): BoardSocketServer {
  const io: BoardSocketServer = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    never,
    SocketData
  >(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = getHandshakeToken(
      socket.handshake.headers.authorization,
      socket.handshake.query,
      socket.handshake.auth
    );

    if (!token) {
      next(new Error("Unauthorized."));
      return;
    }

    try {
      const user = await authenticateAccessToken(prisma, token);

      if (!user) {
        next(new Error("Unauthorized."));
        return;
      }

      socket.data.user = user;
      next();
    } catch {
      next(new Error("Unauthorized."));
    }
  });

  io.on("connection", (socket) => {
    void socket.join(getUserRoom(socket.data.user.id));
    socket.emit("connected", { user: socket.data.user });

    socket.on("project:join", async ({ projectId }, acknowledge) => {
      if (!projectId?.trim()) {
        acknowledge?.({ ok: false, error: "Project is required." });
        return;
      }

      const hasAccess = await canAccessProject(
        prisma,
        projectId,
        socket.data.user.id
      );

      if (!hasAccess) {
        acknowledge?.({ ok: false, error: "Not found." });
        return;
      }

      await socket.join(getProjectRoom(projectId));
      acknowledge?.({ ok: true });
    });

    socket.on("project:leave", async ({ projectId }, acknowledge) => {
      if (!projectId?.trim()) {
        acknowledge?.({ ok: false, error: "Project is required." });
        return;
      }

      await socket.leave(getProjectRoom(projectId));
      acknowledge?.({ ok: true });
    });
  });

  return io;
}
