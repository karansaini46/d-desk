import type {
  Prisma,
  PrismaClient,
  Project,
} from "./generated/prisma/client.ts";

export function getProjectAccessWhere(
  projectId: string,
  userId: string
): Prisma.ProjectWhereInput {
  return {
    id: projectId,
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
  };
}

export async function findAccessibleProject(
  prisma: PrismaClient,
  projectId: string,
  userId: string
): Promise<Project | null> {
  return prisma.project.findFirst({
    where: getProjectAccessWhere(projectId, userId),
  });
}

export async function findOwnedProject(
  prisma: PrismaClient,
  projectId: string,
  ownerId: string
): Promise<Project | null> {
  return prisma.project.findFirst({
    where: {
      id: projectId,
      ownerId,
    },
  });
}

export async function getProjectUserIds(
  prisma: PrismaClient | Prisma.TransactionClient,
  projectId: string
): Promise<string[]> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      ownerId: true,
      members: {
        select: {
          userId: true,
        },
      },
    },
  });

  if (!project) {
    return [];
  }

  return Array.from(
    new Set([
      project.ownerId,
      ...project.members.map((member) => member.userId),
    ])
  );
}

export async function canAssignProjectUser(
  prisma: PrismaClient,
  project: Pick<Project, "id" | "ownerId">,
  userId: string
): Promise<boolean> {
  if (project.ownerId === userId) {
    return true;
  }

  const membership = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: {
        projectId: project.id,
        userId,
      },
    },
  });

  return Boolean(membership);
}
