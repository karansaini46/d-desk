import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.ts";
import type { PrismaClient, Project } from "./generated/prisma/client.ts";
import { validateBody } from "./middleware/validate-body.ts";

type ProjectWithCount = Project & {
  _count: {
    tickets: number;
  };
};

const projectBodySchema = z.object({
  name: z.string("name is required.").trim().min(1, "name is required."),
  description: z.string("description must be a string.").optional(),
});

type ProjectRequestBody = z.infer<typeof projectBodySchema>;

const projectsRouter = Router();

projectsRouter.use(requireAuth);
projectsRouter.get("/", listProjects);
projectsRouter.post("/", validateBody(projectBodySchema), createProject);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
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
