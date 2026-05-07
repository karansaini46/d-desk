import { Router, type Request, type Response } from "express";
import { requireAuth } from "./auth-middleware.ts";
import {
  TicketPriority,
  TicketStatus,
  type PrismaClient,
  type Project,
  type Ticket,
  type TicketActivity,
  type User,
} from "./generated/prisma/client.ts";

type TicketWithRelations = Ticket & {
  assignee?: Pick<User, "id" | "email" | "name"> | null;
  activities?: Pick<TicketActivity, "id" | "message" | "createdAt">[];
  project: Pick<Project, "name">;
};

const workspaceTicketsRouter = Router();

workspaceTicketsRouter.use(requireAuth);
workspaceTicketsRouter.get("/", listWorkspaceTickets);

const statusByModel = {
  [TicketStatus.TODO]: "todo",
  [TicketStatus.IN_PROGRESS]: "in-progress",
  [TicketStatus.DONE]: "done",
  [TicketStatus.CANCELLED]: "cancelled",
} as const;

const priorityByModel = {
  [TicketPriority.LOW]: "low",
  [TicketPriority.MEDIUM]: "medium",
  [TicketPriority.HIGH]: "high",
  [TicketPriority.URGENT]: "urgent",
} as const;

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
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
    projectName: ticket.project.name,
    assigneeId: ticket.assigneeId,
    assignee: ticket.assignee ?? null,
    activities: ticket.activities ?? [],
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
}

export async function listWorkspaceTickets(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const tickets = await getPrisma(request).ticket.findMany({
    where: {
      project: {
        OR: [
          { ownerId: request.user.id },
          {
            members: {
              some: {
                userId: request.user.id,
              },
            },
          },
        ],
      },
    },
    include: {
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
        orderBy: {
          createdAt: "asc",
        },
      },
      project: {
        select: {
          name: true,
        },
      },
    },
    orderBy: {
      updatedAt: "desc",
    },
  });

  response.status(200).json({ tickets: tickets.map(serializeTicket) });
}

export default workspaceTicketsRouter;
