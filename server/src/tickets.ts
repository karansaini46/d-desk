import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.ts";
import {
  TicketPriority,
  TicketStatus,
  type Prisma,
  type PrismaClient,
  type Ticket,
  type User,
} from "./generated/prisma/client.ts";
import { validateBody } from "./middleware/validate-body.ts";
import {
  emitTicketCreated,
  emitTicketDeleted,
  emitTicketUpdated,
  type BoardSocketServer,
} from "./socket.ts";

type BulkTicketCreateData = Prisma.TicketCreateManyInput & {
  id: string;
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

const bulkCreateFailureMessage =
  "Some tickets could not be created — please try again.";

const ticketStatusSchema = z.enum(
  ["todo", "in-progress", "done"],
  "status must be one of: todo, in-progress, done."
);
const ticketPrioritySchema = z.enum(
  ["low", "medium", "high"],
  "priority must be one of: low, medium, high."
);
const acceptanceCriteriaSchema = z.array(
  z
    .string("acceptanceCriteria must be an array of strings.")
    .trim()
    .min(1, "acceptanceCriteria cannot include empty items."),
  "acceptanceCriteria must be an array of strings."
);
const nullableStringSchema = (message: string) =>
  z.string().trim().min(1, message).nullable().optional();

const createTicketBodySchema = z.object({
  title: z.string("title is required.").trim().min(1, "title is required."),
  description: z.string("description must be a string.").optional(),
  acceptanceCriteria: acceptanceCriteriaSchema.optional(),
  status: ticketStatusSchema.optional(),
  priority: ticketPrioritySchema.optional(),
  assigneeId: nullableStringSchema("assigneeId must be a string or null."),
});
const bulkTicketBodySchema = z
  .array(
    z.object(
      {
        title: z
          .string("title is required.")
          .trim()
          .min(1, "title is required."),
        description: z.string("description must be a string."),
        priority: ticketPrioritySchema,
        acceptanceCriteria: acceptanceCriteriaSchema,
      },
      "each ticket must be an object."
    ),
    "tickets must be an array."
  )
  .min(1, "tickets must include at least one item.");
const updateTicketBodySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "title must be a non-empty string.")
    .optional(),
  description: z
    .string("description must be a string or null.")
    .nullable()
    .optional(),
  acceptanceCriteria: acceptanceCriteriaSchema.optional(),
  status: ticketStatusSchema.optional(),
  priority: ticketPrioritySchema.optional(),
  assigneeId: nullableStringSchema("assigneeId must be a string or null."),
});

type CreateTicketRequestBody = z.infer<typeof createTicketBodySchema>;
type BulkTicketRequestBody = z.infer<typeof bulkTicketBodySchema>[number];
type UpdateTicketRequestBody = z.infer<typeof updateTicketBodySchema>;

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
ticketsRouter.post(
  "/bulk",
  validateBody(bulkTicketBodySchema),
  createTicketsBulk
);
ticketsRouter.post("/", validateBody(createTicketBodySchema), createTicket);
ticketsRouter.patch(
  "/:ticketId",
  validateBody(updateTicketBodySchema),
  updateTicket
);
ticketsRouter.delete("/:ticketId", deleteTicket);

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
    acceptanceCriteria: ticket.acceptanceCriteria ?? [],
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

function sendCreateFailure(response: Response): void {
  response.status(500).json({ error: bulkCreateFailureMessage });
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

function normalizeAcceptanceCriteria(
  acceptanceCriteria: string[] | undefined
): string[] {
  return (acceptanceCriteria ?? [])
    .map((criterion) => criterion.trim())
    .filter(Boolean);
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

  const body = request.body as CreateTicketRequestBody;
  const status =
    body.status === undefined ? TicketStatus.TODO : parseStatus(body.status);
  const priority =
    body.priority === undefined
      ? TicketPriority.MEDIUM
      : parsePriority(body.priority);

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
      acceptanceCriteria: normalizeAcceptanceCriteria(body.acceptanceCriteria),
      status: status ?? TicketStatus.TODO,
      priority: priority ?? TicketPriority.MEDIUM,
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

export async function createTicketsBulk(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const body = request.body as BulkTicketRequestBody[];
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

  const ticketData: BulkTicketCreateData[] = [];

  for (const ticketBody of body) {
    const priority = parsePriority(ticketBody.priority);

    ticketData.push({
      id: randomUUID(),
      title: ticketBody.title.trim(),
      description: ticketBody.description.trim() || null,
      acceptanceCriteria: normalizeAcceptanceCriteria(
        ticketBody.acceptanceCriteria
      ),
      status: TicketStatus.TODO,
      priority: priority ?? TicketPriority.MEDIUM,
      projectId: project.id,
      assigneeId: null,
    });
  }

  const ticketIds = ticketData.map((ticket) => ticket.id);
  let serializedTickets: ReturnType<typeof serializeTicket>[];

  try {
    const createResult = await prisma.ticket.createMany({
      data: ticketData,
    });
    const createdTickets = await prisma.ticket.findMany({
      where: {
        id: { in: ticketIds },
        projectId: project.id,
      },
      include: ticketInclude,
    });
    const ticketsById = new Map(
      createdTickets.map((ticket) => [ticket.id, serializeTicket(ticket)])
    );

    serializedTickets = ticketIds.flatMap((ticketId) => {
      const ticket = ticketsById.get(ticketId);

      return ticket ? [ticket] : [];
    });

    if (
      createResult.count !== ticketData.length ||
      serializedTickets.length !== ticketData.length
    ) {
      sendCreateFailure(response);
      return;
    }
  } catch {
    sendCreateFailure(response);
    return;
  }

  for (const ticket of serializedTickets) {
    emitTicketCreated(getSocketServer(request), {
      projectId: project.id,
      ticket,
    });
  }

  response.status(201).json({ tickets: serializedTickets });
}

export async function updateTicket(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const body = request.body as UpdateTicketRequestBody;
  const data: Partial<{
    title: string;
    description: string | null;
    acceptanceCriteria: string[];
    status: TicketStatus;
    priority: TicketPriority;
    assigneeId: string | null;
  }> = {};

  if (body.title !== undefined) {
    data.title = body.title.trim();
  }

  if (body.description !== undefined) {
    data.description = body.description?.trim() || null;
  }

  if (body.acceptanceCriteria !== undefined) {
    data.acceptanceCriteria = normalizeAcceptanceCriteria(
      body.acceptanceCriteria
    );
  }

  if (body.status !== undefined) {
    const status = parseStatus(body.status);
    data.status = status ?? undefined;
  }

  if (body.priority !== undefined) {
    const priority = parsePriority(body.priority);
    data.priority = priority ?? undefined;
  }

  if (body.assigneeId !== undefined) {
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

  await prisma.ticket.delete({
    where: { id: existingTicket.id },
  });

  emitTicketDeleted(getSocketServer(request), {
    projectId: project.id,
    ticketId: existingTicket.id,
  });

  response.status(204).send();
}

export default ticketsRouter;
