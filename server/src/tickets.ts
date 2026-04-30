import { Router, type Request, type Response } from "express";
import { requireAuth } from "./auth-middleware.ts";
import {
  TicketPriority,
  TicketStatus,
  type PrismaClient,
  type Ticket,
  type User,
} from "./generated/prisma/client.ts";
import {
  emitTicketCreated,
  emitTicketDeleted,
  emitTicketUpdated,
  type BoardSocketServer,
} from "./socket.ts";

type TicketRequestBody = {
  title?: unknown;
  description?: unknown;
  status?: unknown;
  priority?: unknown;
  assigneeId?: unknown;
};

type TicketWithAssignee = Ticket & {
  assignee?: Pick<User, "id" | "email" | "name"> | null;
};

const statusByInput = {
  todo: TicketStatus.TODO,
  "in-progress": TicketStatus.IN_PROGRESS,
  done: TicketStatus.DONE,
} as const;

const statusByModel = {
  [TicketStatus.TODO]: "todo",
  [TicketStatus.IN_PROGRESS]: "in-progress",
  [TicketStatus.DONE]: "done",
} as const;

const priorityByInput = {
  low: TicketPriority.LOW,
  medium: TicketPriority.MEDIUM,
  high: TicketPriority.HIGH,
} as const;

const priorityByModel = {
  [TicketPriority.LOW]: "low",
  [TicketPriority.MEDIUM]: "medium",
  [TicketPriority.HIGH]: "high",
} as const;

const ticketInclude = {
  assignee: {
    select: {
      id: true,
      email: true,
      name: true,
    },
  },
} as const;

const ticketsRouter = Router({ mergeParams: true });

ticketsRouter.use(requireAuth);
ticketsRouter.get("/", listTickets);
ticketsRouter.post("/", createTicket);
ticketsRouter.patch("/:ticketId", updateTicket);
ticketsRouter.delete("/:ticketId", deleteTicket);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function getSocketServer(request: Request): BoardSocketServer | undefined {
  return request.app.locals.socketServer as BoardSocketServer | undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null | undefined {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim().length > 0)
  );
}

function getRouteParam(value: string | string[] | undefined): string | null {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  return value;
}

function parseStatus(value: unknown): TicketStatus | null {
  if (typeof value !== "string") {
    return null;
  }

  return statusByInput[value as keyof typeof statusByInput] ?? null;
}

function parsePriority(value: unknown): TicketPriority | null {
  if (typeof value !== "string") {
    return null;
  }

  return priorityByInput[value as keyof typeof priorityByInput] ?? null;
}

function serializeTicket(ticket: TicketWithAssignee) {
  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description,
    status: statusByModel[ticket.status],
    priority: priorityByModel[ticket.priority],
    projectId: ticket.projectId,
    assigneeId: ticket.assigneeId,
    assignee: ticket.assignee ?? null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
}

function sendBadRequest(response: Response, error: string): void {
  response.status(400).json({ error });
}

function sendNotFound(response: Response): void {
  response.status(404).json({ error: "Not found." });
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

async function findOwnedProject(
  prisma: PrismaClient,
  projectId: string,
  ownerId: string
) {
  return prisma.project.findFirst({
    where: {
      id: projectId,
      ownerId,
    },
  });
}

async function validateAssigneeId(
  prisma: PrismaClient,
  assigneeId: string | null | undefined,
  response: Response
): Promise<boolean> {
  if (!assigneeId) {
    return true;
  }

  const assignee = await prisma.user.findUnique({
    where: { id: assigneeId },
  });

  if (!assignee) {
    sendBadRequest(response, "assigneeId must reference an existing user.");
    return false;
  }

  return true;
}

export async function listTickets(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const prisma = getPrisma(request);
  const projectId = getRouteParam(request.params.id);

  if (!projectId) {
    sendNotFound(response);
    return;
  }

  const project = await findOwnedProject(prisma, projectId, request.user.id);

  if (!project) {
    sendNotFound(response);
    return;
  }

  const tickets = await prisma.ticket.findMany({
    where: { projectId: project.id },
    include: ticketInclude,
    orderBy: { createdAt: "asc" },
  });

  response.status(200).json({ tickets: tickets.map(serializeTicket) });
}

export async function createTicket(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const body = request.body as TicketRequestBody;

  if (!isNonEmptyString(body?.title)) {
    sendBadRequest(response, "title is required.");
    return;
  }

  if (body.description !== undefined && typeof body.description !== "string") {
    sendBadRequest(response, "description must be a string.");
    return;
  }

  const status =
    body.status === undefined ? TicketStatus.TODO : parseStatus(body.status);
  if (!status) {
    sendBadRequest(response, "status must be one of: todo, in-progress, done.");
    return;
  }

  const priority =
    body.priority === undefined
      ? TicketPriority.MEDIUM
      : parsePriority(body.priority);
  if (!priority) {
    sendBadRequest(response, "priority must be one of: low, medium, high.");
    return;
  }

  if (!isNullableString(body.assigneeId)) {
    sendBadRequest(response, "assigneeId must be a string or null.");
    return;
  }

  const prisma = getPrisma(request);
  const projectId = getRouteParam(request.params.id);

  if (!projectId) {
    sendNotFound(response);
    return;
  }

  const project = await findOwnedProject(prisma, projectId, request.user.id);

  if (!project) {
    sendNotFound(response);
    return;
  }

  const assigneeId = body.assigneeId?.trim() || null;
  if (!(await validateAssigneeId(prisma, assigneeId, response))) {
    return;
  }

  const ticket = await prisma.ticket.create({
    data: {
      title: body.title.trim(),
      description: body.description?.trim() || null,
      status,
      priority,
      projectId: project.id,
      assigneeId,
    },
    include: ticketInclude,
  });

  const serializedTicket = serializeTicket(ticket);

  emitTicketCreated(getSocketServer(request), {
    projectId: project.id,
    ticket: serializedTicket,
  });

  response.status(201).json({ ticket: serializedTicket });
}

export async function updateTicket(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const body = request.body as TicketRequestBody;
  const data: Partial<{
    title: string;
    description: string | null;
    status: TicketStatus;
    priority: TicketPriority;
    assigneeId: string | null;
  }> = {};

  if (body.title !== undefined) {
    if (!isNonEmptyString(body.title)) {
      sendBadRequest(response, "title must be a non-empty string.");
      return;
    }

    data.title = body.title.trim();
  }

  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") {
      sendBadRequest(response, "description must be a string or null.");
      return;
    }

    data.description = body.description?.trim() || null;
  }

  if (body.status !== undefined) {
    const status = parseStatus(body.status);
    if (!status) {
      sendBadRequest(
        response,
        "status must be one of: todo, in-progress, done."
      );
      return;
    }

    data.status = status;
  }

  if (body.priority !== undefined) {
    const priority = parsePriority(body.priority);
    if (!priority) {
      sendBadRequest(response, "priority must be one of: low, medium, high.");
      return;
    }

    data.priority = priority;
  }

  if (body.assigneeId !== undefined) {
    if (!isNullableString(body.assigneeId)) {
      sendBadRequest(response, "assigneeId must be a string or null.");
      return;
    }

    data.assigneeId = body.assigneeId?.trim() || null;
  }

  const prisma = getPrisma(request);
  const projectId = getRouteParam(request.params.id);
  const ticketId = getRouteParam(request.params.ticketId);

  if (!projectId || !ticketId) {
    sendNotFound(response);
    return;
  }

  const project = await findOwnedProject(prisma, projectId, request.user.id);

  if (!project) {
    sendNotFound(response);
    return;
  }

  const existingTicket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      projectId: project.id,
    },
    include: ticketInclude,
  });

  if (!existingTicket) {
    sendNotFound(response);
    return;
  }

  if (!(await validateAssigneeId(prisma, data.assigneeId, response))) {
    return;
  }

  const ticket = await prisma.ticket.update({
    where: { id: existingTicket.id },
    data,
    include: ticketInclude,
  });

  const serializedTicket = serializeTicket(ticket);

  emitTicketUpdated(getSocketServer(request), {
    projectId: project.id,
    ticket: serializedTicket,
  });

  response.status(200).json({ ticket: serializedTicket });
}

export async function deleteTicket(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const prisma = getPrisma(request);
  const projectId = getRouteParam(request.params.id);
  const ticketId = getRouteParam(request.params.ticketId);

  if (!projectId || !ticketId) {
    sendNotFound(response);
    return;
  }

  const project = await findOwnedProject(prisma, projectId, request.user.id);

  if (!project) {
    sendNotFound(response);
    return;
  }

  const existingTicket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      projectId: project.id,
    },
    include: ticketInclude,
  });

  if (!existingTicket) {
    sendNotFound(response);
    return;
  }

  const serializedTicket = serializeTicket(existingTicket);

  await prisma.ticket.delete({
    where: { id: existingTicket.id },
  });

  emitTicketDeleted(getSocketServer(request), {
    projectId: project.id,
    ticket: serializedTicket,
  });

  response.status(204).send();
}

export default ticketsRouter;
