import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.ts";
import {
  TicketStatus,
  type PrismaClient,
  type Project,
  type Ticket,
} from "./generated/prisma/client.ts";
import { validateBody } from "./middleware/validate-body.ts";
import { findOwnedProject, getProjectAccessWhere } from "./project-access.ts";
import { emitProjectUpdated, type BoardSocketServer } from "./socket.ts";

type ProjectWithTickets = Project & {
  _count?: {
    tickets: number;
  };
  tickets?: Pick<Ticket, "status" | "updatedAt">[];
};

const projectBodySchema = z.object({
  name: z.string("name is required.").trim().min(1, "name is required."),
  description: z.string("description must be a string.").optional(),
});

const updateProjectBodySchema = z.object({
  name: z
    .string("name must be a string.")
    .trim()
    .min(1, "name must be a non-empty string.")
    .optional(),
  description: z
    .string("description must be a string or null.")
    .nullable()
    .optional(),
});

type ProjectRequestBody = z.infer<typeof projectBodySchema>;
type UpdateProjectRequestBody = z.infer<typeof updateProjectBodySchema>;

const projectsRouter = Router();

projectsRouter.use(requireAuth);
projectsRouter.get("/", listProjects);
projectsRouter.get("/dashboard", getProjectsDashboard);
projectsRouter.post("/", validateBody(projectBodySchema), createProject);
projectsRouter.get("/:projectId", getProject);
projectsRouter.patch(
  "/:projectId",
  validateBody(updateProjectBodySchema),
  updateProject
);
projectsRouter.delete("/:projectId", deleteProject);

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

function getStatusCounts(tickets: Pick<Ticket, "status">[] = []) {
  return tickets.reduce(
    (counts, ticket) => {
      if (ticket.status === TicketStatus.TODO) {
        counts.todo += 1;
      } else if (ticket.status === TicketStatus.IN_PROGRESS) {
        counts.inProgress += 1;
      } else if (ticket.status === TicketStatus.DONE) {
        counts.done += 1;
      } else if (ticket.status === TicketStatus.CANCELLED) {
        counts.cancelled += 1;
      }

      return counts;
    },
    {
      todo: 0,
      inProgress: 0,
      done: 0,
      cancelled: 0,
    }
  );
}

function getStartOfWeek(): Date {
  const now = new Date();
  const start = new Date(now);
  const day = start.getDay();
  const offset = day === 0 ? 6 : day - 1;

  start.setDate(start.getDate() - offset);
  start.setHours(0, 0, 0, 0);

  return start;
}

function getLastActivityAt(project: ProjectWithTickets): Date {
  return (project.tickets ?? []).reduce((latest, ticket) => {
    return ticket.updatedAt > latest ? ticket.updatedAt : latest;
  }, project.updatedAt);
}

function serializeProject(project: ProjectWithTickets, currentUserId: string) {
  const ticketCount = project._count?.tickets ?? project.tickets?.length ?? 0;
  const statusCounts = getStatusCounts(project.tickets);
  const progress =
    ticketCount === 0 ? 0 : Math.round((statusCounts.done / ticketCount) * 100);

  return {
    id: project.id,
    name: project.name,
    description: project.description,
    ticketCount,
    statusCounts,
    progress,
    currentUserRole: project.ownerId === currentUserId ? "owner" : "member",
    lastActivityAt: getLastActivityAt(project),
    updatedAt: project.updatedAt,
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

function sendConflict(response: Response): void {
  response
    .status(409)
    .json({ error: "A project with that name already exists." });
}

function sendNotFound(response: Response): void {
  response.status(404).json({ error: "Not found." });
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

async function findProjectByName(
  prisma: PrismaClient,
  ownerId: string,
  name: string
) {
  return prisma.project.findUnique({
    where: {
      ownerId_name: {
        ownerId,
        name,
      },
    },
  });
}

async function findProjects(prisma: PrismaClient, userId: string) {
  return prisma.project.findMany({
    where: {
      OR: [
        { ownerId: userId },
        {
          members: {
            some: {
              userId,
            },
          },
        },
      ],
    },
    include: {
      tickets: {
        select: {
          status: true,
          updatedAt: true,
        },
      },
      _count: {
        select: {
          tickets: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function listProjects(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const projects = await findProjects(getPrisma(request), request.user.id);

  response.status(200).json({
    projects: projects.map((project) =>
      serializeProject(project, request.user!.id)
    ),
  });
}

export async function getProjectsDashboard(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const projects = await findProjects(getPrisma(request), request.user.id);
  const serializedProjects = projects.map((project) =>
    serializeProject(project, request.user!.id)
  );
  const startOfWeek = getStartOfWeek();
  const stats = projects.reduce(
    (totals, project) => {
      const tickets = project.tickets ?? [];
      const statusCounts = getStatusCounts(tickets);

      totals.totalTickets += tickets.length;
      totals.inProgress += statusCounts.inProgress;
      totals.completedThisWeek += tickets.filter(
        (ticket) =>
          ticket.status === TicketStatus.DONE && ticket.updatedAt >= startOfWeek
      ).length;

      return totals;
    },
    {
      totalProjects: projects.length,
      totalTickets: 0,
      completedThisWeek: 0,
      inProgress: 0,
    }
  );

  response.status(200).json({ projects: serializedProjects, stats });
}

export async function createProject(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const body = request.body as ProjectRequestBody;
  const prisma = getPrisma(request);
  const name = body.name.trim();
  const description = body.description?.trim() || null;
  const existingProject = await findProjectByName(
    prisma,
    request.user.id,
    name
  );

  if (existingProject) {
    sendConflict(response);
    return;
  }

  const project = await prisma.project.create({
    data: {
      name,
      description,
      ownerId: request.user.id,
    },
    include: {
      tickets: {
        select: {
          status: true,
          updatedAt: true,
        },
      },
      _count: {
        select: {
          tickets: true,
        },
      },
    },
  });

  response.status(201).json({
    project: serializeProject(project, request.user.id),
  });
}

export async function getProject(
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

  const project = await getPrisma(request).project.findFirst({
    where: getProjectAccessWhere(projectId, request.user.id),
    include: {
      tickets: {
        select: {
          status: true,
          updatedAt: true,
        },
      },
      _count: {
        select: {
          tickets: true,
        },
      },
    },
  });

  if (!project) {
    sendNotFound(response);
    return;
  }

  response.status(200).json({
    project: serializeProject(project, request.user.id),
  });
}

export async function updateProject(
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

  const body = request.body as UpdateProjectRequestBody;
  const prisma = getPrisma(request);
  const existingProject = await findOwnedProject(
    prisma,
    projectId,
    request.user.id
  );

  if (!existingProject) {
    sendNotFound(response);
    return;
  }

  const data: Partial<Pick<Project, "name" | "description">> = {};

  if (body.name !== undefined) {
    const name = body.name.trim();

    if (name !== existingProject.name) {
      const projectWithName = await findProjectByName(
        prisma,
        request.user.id,
        name
      );

      if (projectWithName) {
        sendConflict(response);
        return;
      }
    }

    data.name = name;
  }

  if (body.description !== undefined) {
    data.description = body.description?.trim() || null;
  }

  const project = await prisma.project.update({
    where: { id: existingProject.id },
    data,
    include: {
      tickets: {
        select: {
          status: true,
          updatedAt: true,
        },
      },
      _count: {
        select: {
          tickets: true,
        },
      },
    },
  });

  emitProjectUpdated(getSocketServer(request), {
    ownerId: project.ownerId,
    project: serializeProjectEvent(project),
  });

  response.status(200).json({
    project: serializeProject(project, request.user.id),
  });
}

export async function deleteProject(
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

  const project = await findOwnedProject(
    getPrisma(request),
    projectId,
    request.user.id
  );

  if (!project) {
    sendNotFound(response);
    return;
  }

  await getPrisma(request).project.delete({
    where: { id: project.id },
  });

  response.status(204).send();
}

export default projectsRouter;
