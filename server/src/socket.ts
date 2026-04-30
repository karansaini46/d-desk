import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import {
  authenticateAccessToken,
  extractBearerToken,
  type AuthenticatedUser,
} from "./auth-middleware.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";

type ServerToClientEvents = {
  connected: (payload: { user: AuthenticatedUser }) => void;
};

type SocketData = {
  user: AuthenticatedUser;
};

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

function getHandshakeToken(
  authorizationHeader: string | undefined,
  query: Record<string, string | string[] | undefined>
): string | null {
  return (
    extractBearerToken(authorizationHeader) ??
    getQueryToken(query.token) ??
    getQueryToken(query.accessToken)
  );
}

export function createSocketServer(
  httpServer: HttpServer,
  prisma: PrismaClient
): Server<never, ServerToClientEvents, never, SocketData> {
  const io = new Server<never, ServerToClientEvents, never, SocketData>(
    httpServer
  );

  io.use(async (socket, next) => {
    const token = getHandshakeToken(
      socket.handshake.headers.authorization,
      socket.handshake.query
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
    socket.emit("connected", { user: socket.data.user });
  });

  return io;
}
