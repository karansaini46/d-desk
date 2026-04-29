import { Router, type Request, type Response } from "express";
import { requireAuth } from "./auth-middleware.ts";
import type { PrismaClient, Project } from "./generated/prisma/client.ts";

type ProjectRequestBody = {
  name?: unknown;
  description?: unknown;
};

const projectsRouter = Router();

projectsRouter.use(requireAuth);
projectsRouter.get("/", listProjects);
projectsRouter.post("/", createProject);
projectsRouter.get("/:id", getProject);
projectsRouter.patch("/:id", updateProject);
projectsRouter.delete("/:id", deleteProject);

function getPrisma(request: Request): PrismaClient {
  return request.app.locals.prisma as PrismaClient;
}

function getOwnerId(request: Request, response: Response): string | null {
  if (!request.user) {
    response.status(500).json({ error: "Authenticated user is unavailable." });
    return null;
  }

  return request.user.id;
}

function getProjectId(request: Request): string {
  const id = request.params.id;

  return Array.isArray(id) ? id[0] : id;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeDescription(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const description = value.trim();

  return description.length > 0 ? description : null;
}

function serializeProject(project: Project) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    ownerId: project.ownerId,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function getErrorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : "";
}

function sendDuplicateName(response: Response): void {
  response
    .status(409)
    .json({ error: "A project with that name already exists." });
}

export async function listProjects(
  request: Request,
  response: Response
): Promise<void> {
  const ownerId = getOwnerId(request, response);

  if (!ownerId) {
    return;
  }

  try {
    const projects = await getPrisma(request).project.findMany({
      where: { ownerId },
      orderBy: { createdAt: "asc" },
    });

    response.status(200).json({ projects: projects.map(serializeProject) });
  } catch {
    response.status(500).json({ error: "Unable to list projects." });
  }
}

export async function createProject(
  request: Request,
  response: Response
): Promise<void> {
  const ownerId = getOwnerId(request, response);

  if (!ownerId) {
    return;
  }

  const body = request.body as ProjectRequestBody;

  if (!isNonEmptyString(body?.name)) {
    response.status(400).json({ error: "name is required." });
    return;
  }

  const description = normalizeDescription(body.description);

  if (body.description !== undefined && description === undefined) {
    response.status(400).json({ error: "description must be a string." });
    return;
  }

  try {
    const project = await getPrisma(request).project.create({
      data: {
        name: body.name.trim(),
        description,
        ownerId,
      },
    });

    response.status(201).json({ project: serializeProject(project) });
  } catch (error) {
    if (getErrorCode(error) === "P2002") {
      sendDuplicateName(response);
      return;
    }

    response.status(500).json({ error: "Unable to create project." });
  }
}

export async function getProject(
  request: Request,
  response: Response
): Promise<void> {
  const ownerId = getOwnerId(request, response);

  if (!ownerId) {
    return;
  }

  try {
    const projectId = getProjectId(request);
    const project = await getPrisma(request).project.findFirst({
      where: {
        id: projectId,
        ownerId,
      },
    });

    if (!project) {
      response.status(404).json({ error: "Project not found." });
      return;
    }

    response.status(200).json({ project: serializeProject(project) });
  } catch {
    response.status(500).json({ error: "Unable to get project." });
  }
}

export async function updateProject(
  request: Request,
  response: Response
): Promise<void> {
  const ownerId = getOwnerId(request, response);

  if (!ownerId) {
    return;
  }

  const body = request.body as ProjectRequestBody;
  const data: { name?: string; description?: string | null } = {};

  if (Object.hasOwn(body ?? {}, "name")) {
    if (!isNonEmptyString(body.name)) {
      response.status(400).json({ error: "name must be a non-empty string." });
      return;
    }

    data.name = body.name.trim();
  }

  if (Object.hasOwn(body ?? {}, "description")) {
    const description = normalizeDescription(body.description);

    if (description === undefined) {
      response.status(400).json({ error: "description must be a string." });
      return;
    }

    data.description = description;
  }

  if (!Object.hasOwn(data, "name") && !Object.hasOwn(data, "description")) {
    response.status(400).json({ error: "No valid project fields provided." });
    return;
  }

  try {
    const projectId = getProjectId(request);
    const project = await getPrisma(request).$transaction(async (tx) => {
      const updateResult = await tx.project.updateMany({
        where: {
          id: projectId,
          ownerId,
        },
        data,
      });

      if (updateResult.count !== 1) {
        return null;
      }

      return tx.project.findUnique({
        where: { id: projectId },
      });
    });

    if (!project) {
      response.status(404).json({ error: "Project not found." });
      return;
    }

    response.status(200).json({ project: serializeProject(project) });
  } catch (error) {
    if (getErrorCode(error) === "P2002") {
      sendDuplicateName(response);
      return;
    }

    response.status(500).json({ error: "Unable to update project." });
  }
}

export async function deleteProject(
  request: Request,
  response: Response
): Promise<void> {
  const ownerId = getOwnerId(request, response);

  if (!ownerId) {
    return;
  }

  try {
    const projectId = getProjectId(request);
    const deleteResult = await getPrisma(request).project.deleteMany({
      where: {
        id: projectId,
        ownerId,
      },
    });

    if (deleteResult.count !== 1) {
      response.status(404).json({ error: "Project not found." });
      return;
    }

    response.status(204).send();
  } catch {
    response.status(500).json({ error: "Unable to delete project." });
  }
}

export default projectsRouter;
