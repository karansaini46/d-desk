import { io, type Socket } from "socket.io-client";
import type {
  Notification,
  Project,
  ProjectChatMessage,
  ProjectTeam,
  Ticket,
} from "@/lib/api";

type ProjectSocketPayload = Pick<
  Project,
  "id" | "name" | "description" | "updatedAt"
>;

type SocketConnectionState = {
  authToken: string | null;
  socket: Socket<ServerToClientEvents, ClientToServerEvents> | null;
};

type ServerToClientEvents = {
  connected: (payload: { user: unknown }) => void;
  "ticket:created": (payload: { projectId: string; ticket: Ticket }) => void;
  "ticket:updated": (payload: { projectId: string; ticket: Ticket }) => void;
  "ticket:deleted": (payload: { projectId: string; ticketId: string }) => void;
  "project:updated": (payload: { project: ProjectSocketPayload }) => void;
  "notification:created": (payload: { notification: Notification }) => void;
  "chat:message-created": (payload: {
    projectId: string;
    message: ProjectChatMessage;
  }) => void;
  "project:team-updated": (payload: {
    projectId: string;
    team: ProjectTeam;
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

const productionSocketUrl = "https://d-desk-server-production.up.railway.app";
const socketUrl =
  (import.meta.env.VITE_SOCKET_URL as string | undefined) ??
  (import.meta.env.PROD ? productionSocketUrl : undefined);

const state: SocketConnectionState = {
  authToken: null,
  socket: null,
};

function createSocket(
  authToken: string
): Socket<ServerToClientEvents, ClientToServerEvents> {
  return socketUrl
    ? io(socketUrl, {
        auth: { token: authToken },
        autoConnect: false,
        reconnection: true,
      })
    : io({
        auth: { token: authToken },
        autoConnect: false,
        reconnection: true,
      });
}

export function setSocketAuthToken(authToken: string | null): void {
  state.authToken = authToken;

  if (!authToken) {
    disconnectSocket();
    return;
  }

  if (!state.socket) {
    state.socket = createSocket(authToken);
    state.socket.connect();
    return;
  }

  state.socket.auth = { token: authToken };

  if (!state.socket.connected) {
    state.socket.connect();
  }
}

export function getSocket() {
  return state.socket;
}

export function ensureSocketConnection(): Socket<
  ServerToClientEvents,
  ClientToServerEvents
> | null {
  if (!state.authToken) {
    return null;
  }

  if (!state.socket) {
    state.socket = createSocket(state.authToken);
  }

  if (!state.socket.connected) {
    state.socket.connect();
  }

  return state.socket;
}

export function disconnectSocket(): void {
  state.authToken = null;

  if (!state.socket) {
    return;
  }

  state.socket.removeAllListeners();
  state.socket.disconnect();
  state.socket = null;
}

export function joinProjectRoom(
  projectId: string,
  acknowledge?: (payload: { ok: boolean; error?: string }) => void
): void {
  const socket = ensureSocketConnection();

  if (!socket) {
    acknowledge?.({ ok: false, error: "Not connected." });
    return;
  }

  socket.emit("project:join", { projectId }, acknowledge);
}

export function leaveProjectRoom(
  projectId: string,
  acknowledge?: (payload: { ok: boolean; error?: string }) => void
): void {
  const socket = getSocket();

  if (!socket) {
    acknowledge?.({ ok: false, error: "Not connected." });
    return;
  }

  socket.emit("project:leave", { projectId }, acknowledge);
}
