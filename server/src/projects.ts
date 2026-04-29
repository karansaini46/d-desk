import { Router, type Request, type Response } from "express";
import { requireAuth } from "./auth-middleware.ts";
import type { PrismaClient, Project } from "./generated/prisma/client.ts";

type ProjectRequestBody = {
  name?: unknown;
  description?: unknown;
};

type ProjectWithCount = Project & {
  _count: {
    tickets: number;
  };
};

const projectsRouter = Router();

projectsRouter.use(requireAuth);
projectsRouter.get("/", listProjects);
projectsRouter.post("/", createProject);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function serializeProject(project: ProjectWithCount) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    ticketCount: project._count.tickets,
    updatedAt: project.updatedAt,
  };
}

function sendBadRequest(response: Response, error: string): void {
  response.status(400).json({ error });
}

function sendConflict(response: Response): void {
  response
    .status(409)
    .json({ error: "A project with that name already exists." });
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

export async function listProjects(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const projects = await getPrisma(request).project.findMany({
    where: { ownerId: request.user.id },
    include: {
      _count: {
        select: {
          tickets: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  response.status(200).json({ projects: projects.map(serializeProject) });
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

  if (!isNonEmptyString(body?.name)) {
    sendBadRequest(response, "name is required.");
    return;
  }

  if (body.description !== undefined && typeof body.description !== "string") {
    sendBadRequest(response, "description must be a string.");
    return;
  }

  const prisma = getPrisma(request);
  const name = body.name.trim();
  const description = body.description?.trim() || null;
  const existingProject = await prisma.project.findUnique({
    where: {
      ownerId_name: {
        ownerId: request.user.id,
        name,
      },
    },
  });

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
      _count: {
        select: {
          tickets: true,
        },
      },
    },
  });

  response.status(201).json({ project: serializeProject(project) });
}

export default projectsRouter;
