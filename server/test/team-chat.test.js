import assert from "node:assert/strict";
import test from "node:test";

import { acceptInvite, createProjectInvitation } from "../dist/team.js";
import { createChatMessage, listChatMessages } from "../dist/chat.js";

function createDate(offset = 0) {
  return new Date(Date.UTC(2026, 4, 6, 12, offset, 0));
}

function createPrismaStub() {
  const users = [
    {
      id: "user-owner",
      email: "owner@example.com",
      name: "Owner",
    },
    {
      id: "user-member",
      email: "member@example.com",
      name: "Member",
    },
    {
      id: "user-other",
      email: "other@example.com",
      name: "Other",
    },
  ];
  const projects = [
    {
      id: "project-1",
      name: "Launch",
      description: null,
      ownerId: "user-owner",
      createdAt: createDate(),
      updatedAt: createDate(),
    },
  ];
  const members = [];
  const invitations = [];
  const chatMessages = [];

  function projectMatchesAccess(project, where) {
    if (where.id && project.id !== where.id) {
      return false;
    }

    if (!where.OR) {
      return project.ownerId === where.ownerId;
    }

    return where.OR.some((condition) => {
      if (condition.ownerId) {
        return project.ownerId === condition.ownerId;
      }

      const userId = condition.members?.some?.userId;

      return members.some(
        (member) => member.projectId === project.id && member.userId === userId
      );
    });
  }

  function serializeTeamProject(project) {
    return {
      ...project,
      owner: users.find((user) => user.id === project.ownerId),
      members: members
        .filter((member) => member.projectId === project.id)
        .map((member) => ({
          ...member,
          user: users.find((user) => user.id === member.userId),
        })),
      invitations: invitations
        .filter(
          (invitation) =>
            invitation.projectId === project.id &&
            !invitation.acceptedAt &&
            !invitation.cancelledAt &&
            invitation.expiresAt > new Date()
        )
        .map((invitation) => ({
          ...invitation,
          invitedBy: users.find((user) => user.id === invitation.invitedById),
        })),
    };
  }

  const prisma = {
    project: {
      async findFirst({ where }) {
        return (
          projects.find((project) => projectMatchesAccess(project, where)) ??
          null
        );
      },
      async findUnique({ where, include }) {
        const project = projects.find((item) => item.id === where.id) ?? null;

        if (!project || !include) {
          return project;
        }

        return serializeTeamProject(project);
      },
    },
    projectInvitation: {
      async updateMany({ where, data }) {
        let count = 0;

        invitations.forEach((invitation) => {
          const matches =
            (!where.id || invitation.id === where.id) &&
            (!where.projectId || invitation.projectId === where.projectId) &&
            (!where.email || invitation.email === where.email) &&
            invitation.acceptedAt === where.acceptedAt &&
            invitation.cancelledAt === where.cancelledAt;

          if (matches) {
            Object.assign(invitation, data);
            count += 1;
          }
        });

        return { count };
      },
      async create({ data, include }) {
        const invitation = {
          id: `invitation-${invitations.length + 1}`,
          ...data,
          acceptedById: null,
          acceptedAt: null,
          cancelledAt: null,
          createdAt: createDate(invitations.length + 1),
          updatedAt: createDate(invitations.length + 1),
        };

        invitations.push(invitation);

        return include
          ? {
              ...invitation,
              invitedBy: users.find(
                (user) => user.id === invitation.invitedById
              ),
            }
          : invitation;
      },
      async findUnique({ where, include }) {
        const invitation =
          invitations.find((item) => item.tokenHash === where.tokenHash) ??
          null;

        if (!invitation || !include) {
          return invitation;
        }

        return {
          ...invitation,
          project: projects.find(
            (project) => project.id === invitation.projectId
          ),
        };
      },
      async update({ where, data }) {
        const invitation = invitations.find((item) => item.id === where.id);
        Object.assign(invitation, data, { updatedAt: createDate(20) });

        return invitation;
      },
    },
    projectMember: {
      async findUnique({ where }) {
        return (
          members.find(
            (member) =>
              member.projectId === where.projectId_userId.projectId &&
              member.userId === where.projectId_userId.userId
          ) ?? null
        );
      },
      async upsert({ create }) {
        const existing = members.find(
          (member) =>
            member.projectId === create.projectId &&
            member.userId === create.userId
        );

        if (existing) {
          return existing;
        }

        const member = {
          id: `member-${members.length + 1}`,
          ...create,
          createdAt: createDate(10 + members.length),
          updatedAt: createDate(10 + members.length),
        };

        members.push(member);

        return member;
      },
    },
    user: {
      async findUnique({ where }) {
        return (
          users.find(
            (user) => user.email === where.email || user.id === where.id
          ) ?? null
        );
      },
    },
    projectChatMessage: {
      async findMany({ where }) {
        return chatMessages
          .filter((message) => message.projectId === where.projectId)
          .map((message) => ({
            ...message,
            user: users.find((user) => user.id === message.userId),
          }));
      },
      async create({ data }) {
        const message = {
          id: `message-${chatMessages.length + 1}`,
          ...data,
          createdAt: createDate(30 + chatMessages.length),
        };

        chatMessages.push(message);

        return {
          ...message,
          user: users.find((user) => user.id === message.userId),
        };
      },
    },
    async $transaction(callback) {
      return callback(prisma);
    },
  };

  return {
    chatMessages,
    invitations,
    members,
    prisma,
  };
}

function createMockResponse() {
  return {
    body: undefined,
    statusCode: undefined,
    sent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      this.sent = true;
      return this;
    },
  };
}

function createMockSocketServer() {
  const events = [];

  return {
    events,
    to(room) {
      return {
        emit(event, payload) {
          events.push({ event, payload, room });
        },
      };
    },
  };
}

function createMockRequest({
  body = {},
  params = {},
  prisma,
  socketServer = createMockSocketServer(),
  user,
} = {}) {
  return {
    app: {
      locals: {
        prisma,
        socketServer,
      },
    },
    body,
    get(name) {
      return name.toLowerCase() === "origin"
        ? "http://localhost:5173"
        : undefined;
    },
    params: {
      projectId: "project-1",
      ...params,
    },
    user: user ?? {
      id: "user-owner",
      email: "owner@example.com",
      name: "Owner",
    },
  };
}

function getToken(inviteUrl) {
  return inviteUrl.split("/").at(-1);
}

test("project owner creates a hashed invite link", async () => {
  const { invitations, prisma } = createPrismaStub();
  const response = createMockResponse();

  await createProjectInvitation(
    createMockRequest({
      body: { email: " Member@Example.com " },
      prisma,
    }),
    response
  );

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.invitation.email, "member@example.com");
  assert.match(response.body.inviteUrl, /^http:\/\/localhost:5173\/invites\//);
  assert.equal(invitations.length, 1);
  assert.notEqual(invitations[0].tokenHash, getToken(response.body.inviteUrl));
});

test("matching invited user accepts an invite and becomes a member", async () => {
  const { members, prisma } = createPrismaStub();
  const inviteResponse = createMockResponse();

  await createProjectInvitation(
    createMockRequest({
      body: { email: "member@example.com" },
      prisma,
    }),
    inviteResponse
  );

  const acceptResponse = createMockResponse();

  await acceptInvite(
    createMockRequest({
      params: { token: getToken(inviteResponse.body.inviteUrl) },
      prisma,
      user: {
        id: "user-member",
        email: "member@example.com",
        name: "Member",
      },
    }),
    acceptResponse
  );

  assert.equal(acceptResponse.statusCode, 200);
  assert.equal(acceptResponse.body.project.id, "project-1");
  assert.equal(members.length, 1);
  assert.equal(members[0].userId, "user-member");
});

test("invite acceptance rejects a different authenticated email", async () => {
  const { members, prisma } = createPrismaStub();
  const inviteResponse = createMockResponse();

  await createProjectInvitation(
    createMockRequest({
      body: { email: "member@example.com" },
      prisma,
    }),
    inviteResponse
  );

  const acceptResponse = createMockResponse();

  await acceptInvite(
    createMockRequest({
      params: { token: getToken(inviteResponse.body.inviteUrl) },
      prisma,
      user: {
        id: "user-other",
        email: "other@example.com",
        name: "Other",
      },
    }),
    acceptResponse
  );

  assert.equal(acceptResponse.statusCode, 403);
  assert.equal(members.length, 0);
});

test("project members can create and list chat messages", async () => {
  const { members, prisma } = createPrismaStub();
  members.push({
    id: "member-1",
    projectId: "project-1",
    userId: "user-member",
    createdAt: createDate(),
    updatedAt: createDate(),
  });
  const socketServer = createMockSocketServer();
  const createResponse = createMockResponse();

  await createChatMessage(
    createMockRequest({
      body: { message: " Ready to review " },
      prisma,
      socketServer,
      user: {
        id: "user-member",
        email: "member@example.com",
        name: "Member",
      },
    }),
    createResponse
  );

  assert.equal(createResponse.statusCode, 201);
  assert.equal(createResponse.body.message.message, "Ready to review");
  assert.equal(socketServer.events[0].event, "chat:message-created");

  const listResponse = createMockResponse();

  await listChatMessages(
    createMockRequest({
      prisma,
      user: {
        id: "user-member",
        email: "member@example.com",
        name: "Member",
      },
    }),
    listResponse
  );

  assert.equal(listResponse.statusCode, 200);
  assert.equal(listResponse.body.messages.length, 1);
  assert.equal(listResponse.body.messages[0].author.id, "user-member");
});
