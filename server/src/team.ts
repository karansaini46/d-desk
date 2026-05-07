import { createHash, randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.ts";
import type {
  PrismaClient,
  ProjectInvitation,
  ProjectMember,
  User,
} from "./generated/prisma/client.ts";
import { validateBody } from "./middleware/validate-body.ts";
import { findAccessibleProject, findOwnedProject } from "./project-access.ts";
import { emitProjectTeamUpdated, type BoardSocketServer } from "./socket.ts";

type TeamUser = Pick<User, "id" | "email" | "name">;
type ProjectMemberWithUser = ProjectMember & {
  user: TeamUser;
};
type ProjectInvitationWithInviter = ProjectInvitation & {
  invitedBy: TeamUser;
};

const inviteBodySchema = z.object({
  email: z
    .string("email is required.")
    .trim()
    .email("email must be a valid email address."),
});
const emptyBodySchema = z.object({}).strict();
const inviteTokenBytes = 32;
const inviteTtlMs = 7 * 24 * 60 * 60 * 1000;

type InviteRequestBody = z.infer<typeof inviteBodySchema>;

export const projectTeamRouter = Router({ mergeParams: true });
export const invitesRouter = Router();

projectTeamRouter.use(requireAuth);
projectTeamRouter.get("/", listProjectTeam);
projectTeamRouter.post(
  "/invitations",
  validateBody(inviteBodySchema),
  createProjectInvitation
);
projectTeamRouter.delete("/invitations/:invitationId", cancelProjectInvitation);
projectTeamRouter.delete("/members/:memberId", removeProjectMember);

invitesRouter.use(requireAuth);
invitesRouter.post(
  "/:token/accept",
  validateBody(emptyBodySchema),
  acceptInvite
);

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

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function createInviteToken(): string {
  return randomBytes(inviteTokenBytes).toString("hex");
}

function getInviteUrl(request: Request, token: string): string {
  const origin =
    request.get("origin") ?? process.env.CLIENT_URL ?? "http://localhost:5173";

  return `${origin.replace(/\/$/, "")}/invites/${token}`;
}

function sendUnauthorized(response: Response): void {
  response.status(401).json({ error: "Unauthorized." });
}

function sendForbidden(response: Response): void {
  response.status(403).json({ error: "Forbidden." });
}

function sendNotFound(response: Response): void {
  response.status(404).json({ error: "Not found." });
}

function sendBadRequest(response: Response, error: string): void {
  response.status(400).json({ error });
}

function serializeUser(user: TeamUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
  };
}

function serializeMember(member: ProjectMemberWithUser) {
  return {
    id: member.id,
    user: serializeUser(member.user),
    createdAt: member.createdAt,
  };
}

function serializeInvitation(invitation: ProjectInvitationWithInviter) {
  return {
    id: invitation.id,
    email: invitation.email,
    invitedBy: serializeUser(invitation.invitedBy),
    expiresAt: invitation.expiresAt,
    createdAt: invitation.createdAt,
  };
}

async function loadProjectTeam(prisma: PrismaClient, projectId: string) {
  return prisma.project.findUnique({
    where: { id: projectId },
    include: {
      owner: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
      members: {
        include: {
          user: {
            select: {
              id: true,
              email: true,
              name: true,
            },
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      },
      invitations: {
        where: {
          acceptedAt: null,
          cancelledAt: null,
          expiresAt: {
            gt: new Date(),
          },
        },
        include: {
          invitedBy: {
            select: {
              id: true,
              email: true,
              name: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });
}

async function emitTeamUpdated(
  request: Request,
  projectId: string
): Promise<void> {
  const team = await loadProjectTeam(getPrisma(request), projectId);

  if (!team) {
    return;
  }

  emitProjectTeamUpdated(getSocketServer(request), {
    projectId,
    team: {
      owner: serializeUser(team.owner),
      members: team.members.map(serializeMember),
      invitations: team.invitations.map(serializeInvitation),
    },
  });
}

export async function listProjectTeam(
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

  const prisma = getPrisma(request);
  const accessibleProject = await findAccessibleProject(
    prisma,
    projectId,
    request.user.id
  );

  if (!accessibleProject) {
    sendNotFound(response);
    return;
  }

  const team = await loadProjectTeam(prisma, accessibleProject.id);

  if (!team) {
    sendNotFound(response);
    return;
  }

  response.status(200).json({
    owner: serializeUser(team.owner),
    members: team.members.map(serializeMember),
    invitations:
      team.ownerId === request.user.id
        ? team.invitations.map(serializeInvitation)
        : [],
  });
}

export async function createProjectInvitation(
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

  const prisma = getPrisma(request);
  const project = await findOwnedProject(prisma, projectId, request.user.id);

  if (!project) {
    sendForbidden(response);
    return;
  }

  const email = normalizeEmail((request.body as InviteRequestBody).email);

  if (email === request.user.email.toLowerCase()) {
    sendBadRequest(response, "You are already the project owner.");
    return;
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    const existingMember = await prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: project.id,
          userId: existingUser.id,
        },
      },
    });

    if (existingMember) {
      sendBadRequest(response, "That user is already on this project.");
      return;
    }
  }

  await prisma.projectInvitation.updateMany({
    where: {
      projectId: project.id,
      email,
      acceptedAt: null,
      cancelledAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
    data: {
      cancelledAt: new Date(),
    },
  });

  const token = createInviteToken();
  const invitation = await prisma.projectInvitation.create({
    data: {
      projectId: project.id,
      email,
      tokenHash: hashToken(token),
      invitedById: request.user.id,
      expiresAt: new Date(Date.now() + inviteTtlMs),
    },
    include: {
      invitedBy: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
    },
  });

  await emitTeamUpdated(request, project.id);

  response.status(201).json({
    invitation: serializeInvitation(invitation),
    inviteUrl: getInviteUrl(request, token),
  });
}

export async function cancelProjectInvitation(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const projectId = getRouteParam(request.params.projectId);
  const invitationId = getRouteParam(request.params.invitationId);

  if (!projectId || !invitationId) {
    sendNotFound(response);
    return;
  }

  const prisma = getPrisma(request);
  const project = await findOwnedProject(prisma, projectId, request.user.id);

  if (!project) {
    sendForbidden(response);
    return;
  }

  const result = await prisma.projectInvitation.updateMany({
    where: {
      id: invitationId,
      projectId: project.id,
      acceptedAt: null,
      cancelledAt: null,
    },
    data: {
      cancelledAt: new Date(),
    },
  });

  if (result.count === 0) {
    sendNotFound(response);
    return;
  }

  await emitTeamUpdated(request, project.id);
  response.status(204).send();
}

export async function removeProjectMember(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const projectId = getRouteParam(request.params.projectId);
  const memberId = getRouteParam(request.params.memberId);

  if (!projectId || !memberId) {
    sendNotFound(response);
    return;
  }

  const prisma = getPrisma(request);
  const project = await findOwnedProject(prisma, projectId, request.user.id);

  if (!project) {
    sendForbidden(response);
    return;
  }

  const member = await prisma.projectMember.findFirst({
    where: {
      id: memberId,
      projectId: project.id,
    },
  });

  if (!member) {
    sendNotFound(response);
    return;
  }

  await prisma.projectMember.delete({
    where: {
      id: member.id,
    },
  });

  await emitTeamUpdated(request, project.id);
  response.status(204).send();
}

export async function acceptInvite(
  request: Request,
  response: Response
): Promise<void> {
  if (!request.user) {
    sendUnauthorized(response);
    return;
  }

  const token = getRouteParam(request.params.token);

  if (!token) {
    sendNotFound(response);
    return;
  }

  const prisma = getPrisma(request);
  const invitation = await prisma.projectInvitation.findUnique({
    where: {
      tokenHash: hashToken(token),
    },
    include: {
      project: true,
    },
  });

  if (!invitation || invitation.cancelledAt || invitation.acceptedAt) {
    sendNotFound(response);
    return;
  }

  if (invitation.expiresAt <= new Date()) {
    sendBadRequest(response, "This invitation has expired.");
    return;
  }

  if (invitation.email !== request.user.email.toLowerCase()) {
    sendForbidden(response);
    return;
  }

  const projectId = invitation.projectId;

  await prisma.$transaction(async (tx) => {
    if (invitation.project.ownerId !== request.user!.id) {
      await tx.projectMember.upsert({
        where: {
          projectId_userId: {
            projectId,
            userId: request.user!.id,
          },
        },
        update: {},
        create: {
          projectId,
          userId: request.user!.id,
        },
      });
    }

    await tx.projectInvitation.update({
      where: {
        id: invitation.id,
      },
      data: {
        acceptedAt: new Date(),
        acceptedById: request.user!.id,
      },
    });
  });

  await emitTeamUpdated(request, projectId);

  response.status(200).json({
    project: {
      id: invitation.project.id,
      name: invitation.project.name,
    },
  });
}
