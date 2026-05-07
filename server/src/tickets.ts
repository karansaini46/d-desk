import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.ts";
import {
  TicketPriority,
  TicketStatus,
  type Notification,
  type Prisma,
  type PrismaClient,
  type Project,
  type Ticket,
  type TicketActivity,
  type User,
} from "./generated/prisma/client.ts";
import { validateBody } from "./middleware/validate-body.ts";
import {
  canAssignProjectUser,
  findAccessibleProject,
} from "./project-access.ts";
import {
  emitNotificationCreated,
  emitProjectUpdated,
  emitTicketCreated,
  emitTicketDeleted,
  emitTicketUpdated,
  type BoardSocketServer,
} from "./socket.ts";

type BulkTicketCreateData = {
  title: string;
  description: string | null;
  priority: TicketPriority;
  acceptanceCriteria: string[];
};

type TicketWithRelations = Ticket & {
  assignee?: Pick<User, "id" | "email" | "name"> | null;
  activities?: Pick<TicketActivity, "id" | "message" | "createdAt">[];
  project?: Pick<Project, "name"> | null;
};

const statusByInput = {
  todo: TicketStatus.TODO,
  "in-progress": TicketStatus.IN_PROGRESS,
  done: TicketStatus.DONE,
  cancelled: TicketStatus.CANCELLED,
} as const;

const statusByModel = {
  [TicketStatus.TODO]: "todo",
  [TicketStatus.IN_PROGRESS]: "in-progress",
  [TicketStatus.DONE]: "done",
  [TicketStatus.CANCELLED]: "cancelled",
} as const;

const statusLabelByModel = {
  [TicketStatus.TODO]: "Todo",
  [TicketStatus.IN_PROGRESS]: "In Progress",
  [TicketStatus.DONE]: "Done",
  [TicketStatus.CANCELLED]: "Cancelled",
} as const;

const priorityByInput = {
  low: TicketPriority.LOW,
  medium: TicketPriority.MEDIUM,
  high: TicketPriority.HIGH,
  urgent: TicketPriority.URGENT,
} as const;

const priorityByModel = {
  [TicketPriority.LOW]: "low",
  [TicketPriority.MEDIUM]: "medium",
  [TicketPriority.HIGH]: "high",
  [TicketPriority.URGENT]: "urgent",
} as const;

const priorityLabelByModel = {
  [TicketPriority.LOW]: "Low",
  [TicketPriority.MEDIUM]: "Medium",
  [TicketPriority.HIGH]: "High",
  [TicketPriority.URGENT]: "Urgent",
} as const;

const bulkCreateFailureMessage =
  "Some tickets could not be created - please try again.";

const ticketStatusSchema = z.enum(
  ["todo", "in-progress", "done", "cancelled"],
  "status must be one of: todo, in-progress, done, cancelled."
);
const ticketPrioritySchema = z.enum(
  ["low", "medium", "high", "urgent"],
  "priority must be one of: low, medium, high, urgent."
);
const textArraySchema = (fieldName: string) =>
  z.array(
    z
      .string(`${fieldName} must be an array of strings.`)
      .trim()
      .min(1, `${fieldName} cannot include empty items.`),
    `${fieldName} must be an array of strings.`
  );
const acceptanceCriteriaSchema = textArraySchema("acceptanceCriteria");
const labelsSchema = textArraySchema("labels");
const completedCriteriaSchema = textArraySchema("completedAcceptanceCriteria");
const nullableStringSchema = (message: string) =>
  z.string().trim().min(1, message).nullable().optional();
const dueDateSchema = z
  .union([
    z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "dueDate must be YYYY-MM-DD."),
    z.null(),
  ])
  .optional();

const createTicketBodySchema = z.object({
  title: z.string("title is required.").trim().min(1, "title is required."),
  description: z.string("description must be a string.").nullable().optional(),
  acceptanceCriteria: acceptanceCriteriaSchema.optional(),
  completedAcceptanceCriteria: completedCriteriaSchema.optional(),
  labels: labelsSchema.optional(),
  dueDate: dueDateSchema,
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
  completedAcceptanceCriteria: completedCriteriaSchema.optional(),
  labels: labelsSchema.optional(),
  dueDate: dueDateSchema,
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
  activities: {
    select: {
      id: true,
      message: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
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
ticketsRouter.post("/:ticketId/duplicate", duplicateTicket);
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

function getTicketKey(ticketNumber: number): string {
  return `DD-${String(ticketNumber).padStart(2, "0")}`;
}

function serializeTicket(ticket: TicketWithRelations) {
  return {
    id: ticket.id,
    ticketNumber: ticket.ticketNumber,
    ticketKey: getTicketKey(ticket.ticketNumber),
    title: ticket.title,
    description: ticket.description,
    acceptanceCriteria: ticket.acceptanceCriteria ?? [],
    completedAcceptanceCriteria: ticket.completedAcceptanceCriteria ?? [],
    labels: ticket.labels ?? [],
    dueDate: ticket.dueDate,
    status: statusByModel[ticket.status],
    priority: priorityByModel[ticket.priority],
    projectId: ticket.projectId,
    projectName: ticket.project?.name,
    assigneeId: ticket.assigneeId,
    assignee: ticket.assignee ?? null,
    activities: ticket.activities ?? [],
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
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

function serializeProjectEvent(
  project: Pick<Project, "id" | "name" | "description" | "updatedAt">
) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    updatedAt: project.updatedAt,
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

async function validateAssigneeId(
  prisma: PrismaClient,
  project: Pick<Project, "id" | "ownerId">,
  assigneeId: string | null | undefined,
  response: Response
): Promise<boolean> {
  if (!assigneeId) {
    return true;
  }

  const assigneeCanAccessProject = await canAssignProjectUser(
    prisma,
    project,
    assigneeId
  );

  if (!assigneeCanAccessProject) {
    sendBadRequest(response, "assigneeId must reference a project member.");
    return false;
  }

  return true;
}

function normalizeStringArray(value: string[] | undefined): string[] {
  return (value ?? []).map((item) => item.trim()).filter(Boolean);
}

function parseDueDate(
  value: string | null | undefined
): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  return new Date(`${value}T00:00:00.000Z`);
}

async function getNextTicketNumber(
  prisma: Prisma.TransactionClient,
  projectId: string
): Promise<number> {
  const result = await prisma.ticket.aggregate({
    where: { projectId },
    _max: { ticketNumber: true },
  });

  return (result._max.ticketNumber ?? 0) + 1;
}

async function createNotification(
  prisma: Prisma.TransactionClient,
  data: {
    action: string;
    project: Pick<Project, "id" | "name" | "ownerId">;
    ticketId: string;
    userId?: string | null;
  }
): Promise<Notification> {
  return prisma.notification.create({
    data: {
      action: data.action,
      projectName: data.project.name,
      projectId: data.project.id,
      ticketId: data.ticketId,
      userId: data.userId ?? data.project.ownerId,
    },
  });
}

function emitNotifications(
  socketServer: BoardSocketServer | undefined,
  notifications: Notification[]
): void {
  for (const notification of notifications) {
    emitNotificationCreated(socketServer, {
      userId: notification.userId,
      notification: serializeNotification(notification),
    });
  }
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

  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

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

  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

  if (!project) {
    sendNotFound(response);
    return;
  }

  const assigneeId = body.assigneeId?.trim() || null;
  if (!(await validateAssigneeId(prisma, project, assigneeId, response))) {
    return;
  }

  const result = await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.create({
      data: {
        ticketNumber: await getNextTicketNumber(tx, project.id),
        title: body.title.trim(),
        description: body.description?.trim() || null,
        acceptanceCriteria: normalizeStringArray(body.acceptanceCriteria),
        completedAcceptanceCriteria: normalizeStringArray(
          body.completedAcceptanceCriteria
        ),
        labels: normalizeStringArray(body.labels),
        dueDate: parseDueDate(body.dueDate),
        status: status ?? TicketStatus.TODO,
        priority: priority ?? TicketPriority.MEDIUM,
        projectId: project.id,
        assigneeId,
      },
      include: ticketInclude,
    });

    await tx.ticketActivity.create({
      data: {
        ticketId: ticket.id,
        message: "Created",
      },
    });

    const notification = await createNotification(tx, {
      action: "Ticket created",
      project,
      ticketId: ticket.id,
    });
    const touchedProject = await tx.project.update({
      where: { id: project.id },
      data: { updatedAt: new Date() },
    });
    const freshTicket = await tx.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
      include: ticketInclude,
    });

    return {
      notification,
      project: touchedProject,
      ticket: freshTicket,
    };
  });

  const serializedTicket = serializeTicket(result.ticket);
  const socketServer = getSocketServer(request);

  emitTicketCreated(socketServer, {
    projectId: project.id,
    ticket: serializedTicket,
  });
  emitProjectUpdated(socketServer, {
    ownerId: project.ownerId,
    project: serializeProjectEvent(result.project),
  });
  emitNotifications(socketServer, [result.notification]);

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

  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

  if (!project) {
    sendNotFound(response);
    return;
  }

  const ticketData: BulkTicketCreateData[] = body.map((ticketBody) => ({
    title: ticketBody.title.trim(),
    description: ticketBody.description.trim() || null,
    acceptanceCriteria: normalizeStringArray(ticketBody.acceptanceCriteria),
    priority: parsePriority(ticketBody.priority) ?? TicketPriority.MEDIUM,
  }));

  let result: {
    notifications: Notification[];
    project: Project;
    tickets: TicketWithRelations[];
  } | null = null;

  try {
    result = await prisma.$transaction(async (tx) => {
      const notifications: Notification[] = [];
      const createdTicketIds: string[] = [];
      let nextTicketNumber = await getNextTicketNumber(tx, project.id);

      for (const ticketBody of ticketData) {
        const ticketId = randomUUID();
        const ticket = await tx.ticket.create({
          data: {
            id: ticketId,
            ticketNumber: nextTicketNumber,
            title: ticketBody.title,
            description: ticketBody.description,
            acceptanceCriteria: ticketBody.acceptanceCriteria,
            status: TicketStatus.TODO,
            priority: ticketBody.priority,
            projectId: project.id,
            assigneeId: null,
          },
        });

        await tx.ticketActivity.create({
          data: {
            ticketId: ticket.id,
            message: "Created",
          },
        });
        notifications.push(
          await createNotification(tx, {
            action: "Ticket created",
            project,
            ticketId: ticket.id,
          })
        );
        createdTicketIds.push(ticket.id);
        nextTicketNumber += 1;
      }

      const tickets = await tx.ticket.findMany({
        where: {
          id: { in: createdTicketIds },
          projectId: project.id,
        },
        include: ticketInclude,
      });
      const ticketsById = new Map(tickets.map((ticket) => [ticket.id, ticket]));
      const sortedTickets = createdTicketIds.flatMap((ticketId) => {
        const ticket = ticketsById.get(ticketId);

        return ticket ? [ticket] : [];
      });
      const touchedProject = await tx.project.update({
        where: { id: project.id },
        data: { updatedAt: new Date() },
      });

      return {
        notifications,
        project: touchedProject,
        tickets: sortedTickets,
      };
    });
  } catch {
    sendCreateFailure(response);
    return;
  }

  if (!result || result.tickets.length !== ticketData.length) {
    sendCreateFailure(response);
    return;
  }

  const socketServer = getSocketServer(request);
  const serializedTickets = result.tickets.map(serializeTicket);

  for (const ticket of serializedTickets) {
    emitTicketCreated(socketServer, {
      projectId: project.id,
      ticket,
    });
  }

  emitProjectUpdated(socketServer, {
    ownerId: project.ownerId,
    project: serializeProjectEvent(result.project),
  });
  emitNotifications(socketServer, result.notifications);

  response.status(201).json({ tickets: serializedTickets });
}

export async function duplicateTicket(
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

  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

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

  const result = await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.create({
      data: {
        ticketNumber: await getNextTicketNumber(tx, project.id),
        title: `${existingTicket.title} copy`,
        description: existingTicket.description,
        acceptanceCriteria: existingTicket.acceptanceCriteria,
        completedAcceptanceCriteria: [],
        labels: existingTicket.labels,
        dueDate: existingTicket.dueDate,
        status: existingTicket.status,
        priority: existingTicket.priority,
        projectId: project.id,
        assigneeId: existingTicket.assigneeId,
      },
      include: ticketInclude,
    });

    await tx.ticketActivity.create({
      data: {
        ticketId: ticket.id,
        message: "Created",
      },
    });
    const notification = await createNotification(tx, {
      action: "Ticket created",
      project,
      ticketId: ticket.id,
    });
    const touchedProject = await tx.project.update({
      where: { id: project.id },
      data: { updatedAt: new Date() },
    });
    const freshTicket = await tx.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
      include: ticketInclude,
    });

    return {
      notification,
      project: touchedProject,
      ticket: freshTicket,
    };
  });

  const serializedTicket = serializeTicket(result.ticket);
  const socketServer = getSocketServer(request);

  emitTicketCreated(socketServer, {
    projectId: project.id,
    ticket: serializedTicket,
  });
  emitProjectUpdated(socketServer, {
    ownerId: project.ownerId,
    project: serializeProjectEvent(result.project),
  });
  emitNotifications(socketServer, [result.notification]);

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

  const body = request.body as UpdateTicketRequestBody;
  const data: Partial<{
    title: string;
    description: string | null;
    acceptanceCriteria: string[];
    completedAcceptanceCriteria: string[];
    labels: string[];
    dueDate: Date | null;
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
    data.acceptanceCriteria = normalizeStringArray(body.acceptanceCriteria);
  }

  if (body.completedAcceptanceCriteria !== undefined) {
    data.completedAcceptanceCriteria = normalizeStringArray(
      body.completedAcceptanceCriteria
    );
  }

  if (body.labels !== undefined) {
    data.labels = normalizeStringArray(body.labels);
  }

  if (body.dueDate !== undefined) {
    data.dueDate = parseDueDate(body.dueDate);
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

  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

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

  if (!(await validateAssigneeId(prisma, project, data.assigneeId, response))) {
    return;
  }

  const activityMessages: string[] = [];
  const notificationActions: Array<{
    action: string;
    userId?: string | null;
  }> = [];

  if (data.status && data.status !== existingTicket.status) {
    const message = `Status changed to ${statusLabelByModel[data.status]}`;
    activityMessages.push(message);
    notificationActions.push({ action: message });
  }

  if (data.priority && data.priority !== existingTicket.priority) {
    const message = `Priority changed to ${priorityLabelByModel[data.priority]}`;
    activityMessages.push(message);
    notificationActions.push({ action: message });
  }

  if (
    data.assigneeId !== undefined &&
    data.assigneeId !== existingTicket.assigneeId &&
    data.assigneeId
  ) {
    notificationActions.push({
      action: "Ticket assigned",
      userId: data.assigneeId,
    });
  }

  const result = await prisma.$transaction(async (tx) => {
    const updatedTicket = await tx.ticket.update({
      where: { id: existingTicket.id },
      data,
      include: ticketInclude,
    });

    if (activityMessages.length > 0) {
      await tx.ticketActivity.createMany({
        data: activityMessages.map((message) => ({
          ticketId: updatedTicket.id,
          message,
        })),
      });
    }

    const notifications: Notification[] = [];

    for (const notification of notificationActions) {
      notifications.push(
        await createNotification(tx, {
          action: notification.action,
          project,
          ticketId: updatedTicket.id,
          userId: notification.userId,
        })
      );
    }

    const touchedProject = await tx.project.update({
      where: { id: project.id },
      data: { updatedAt: new Date() },
    });
    const freshTicket = await tx.ticket.findUniqueOrThrow({
      where: { id: updatedTicket.id },
      include: ticketInclude,
    });

    return {
      notifications,
      project: touchedProject,
      ticket: freshTicket,
    };
  });

  const serializedTicket = serializeTicket(result.ticket);
  const socketServer = getSocketServer(request);

  emitTicketUpdated(socketServer, {
    projectId: project.id,
    ticket: serializedTicket,
  });
  emitProjectUpdated(socketServer, {
    ownerId: project.ownerId,
    project: serializeProjectEvent(result.project),
  });
  emitNotifications(socketServer, result.notifications);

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

  const project = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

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

  const touchedProject = await prisma.$transaction(async (tx) => {
    await tx.ticket.delete({
      where: { id: existingTicket.id },
    });

    return tx.project.update({
      where: { id: project.id },
      data: { updatedAt: new Date() },
    });
  });

  const socketServer = getSocketServer(request);

  emitTicketDeleted(socketServer, {
    projectId: project.id,
    ticketId: existingTicket.id,
  });
  emitProjectUpdated(socketServer, {
    ownerId: project.ownerId,
    project: serializeProjectEvent(touchedProject),
  });

  response.status(204).send();
}

export default ticketsRouter;
