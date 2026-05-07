import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import jwt from "jsonwebtoken";
import { io as createClient } from "socket.io-client";

import { createApp } from "../dist/app.js";
import { createSocketServer, emitTicketCreated } from "../dist/socket.js";

process.env.JWT_ACCESS_SECRET = "test-access-secret";

function createPrismaStub() {
  const users = [];
  const projects = [];
  const members = [];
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
  const prisma = {
    project: {
      async create({ data }) {
        const project = {
          id: `project-${projects.length + 1}`,
          name: data.name,
          ownerId: data.ownerId,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        projects.push(project);

        return project;
      },
      async findFirst({ where }) {
        return (
          projects.find((project) => projectMatchesAccess(project, where)) ??
          null
        );
      },
    },
    user: {
      async create({ data }) {
        const user = {
          id: `user-${users.length + 1}`,
          email: data.email,
          name: data.name,
          passwordHash: data.passwordHash,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        users.push(user);

        return user;
      },
      async findUnique({ where }) {
        return users.find((user) => user.id === where.id) ?? null;
      },
    },
  };

  return {
    members,
    prisma,
    projects,
    users,
  };
}

async function startServer(prisma) {
  const app = createApp(prisma);
  const httpServer = createServer(app);
  const socketServer = createSocketServer(httpServer, prisma);
  app.locals.socketServer = socketServer;

  await new Promise((resolve) => {
    httpServer.listen(0, "127.0.0.1", resolve);
  });

  const address = httpServer.address();

  assert(address && typeof address === "object");

  return {
    socketServer,
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      await new Promise((resolve) => {
        socketServer.close(resolve);
      });
    },
  };
}

function createAccessToken(user, options = {}) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: "15m", ...options }
  );
}

function connect(url, options = {}) {
  return createClient(url, {
    reconnection: false,
    timeout: 1_000,
    transports: ["websocket"],
    ...options,
  });
}

async function waitForConnectionRejection(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Expected socket connection to be rejected."));
    }, 1_000);

    socket.on("connect", () => {
      clearTimeout(timer);
      socket.close();
      reject(new Error("Expected socket connection to be rejected."));
    });

    socket.on("connect_error", (error) => {
      clearTimeout(timer);
      socket.close();
      resolve(error);
    });
  });
}

async function waitForConnectedEvent(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Expected connected event."));
    }, 1_000);

    socket.on("connect_error", (error) => {
      clearTimeout(timer);
      socket.close();
      reject(error);
    });

    socket.on("connected", (payload) => {
      clearTimeout(timer);
      socket.close();
      resolve(payload);
    });
  });
}

async function waitForConnection(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Expected socket connection."));
    }, 1_000);

    socket.on("connect_error", (error) => {
      clearTimeout(timer);
      socket.close();
      reject(error);
    });

    socket.on("connect", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function joinProject(socket, projectId) {
  return new Promise((resolve) => {
    socket.emit("project:join", { projectId }, resolve);
  });
}

async function leaveProject(socket, projectId) {
  return new Promise((resolve) => {
    socket.emit("project:leave", { projectId }, resolve);
  });
}

async function waitForSocketEvent(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Expected ${event} event.`));
    }, 1_000);

    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

test("socket connection is rejected without a token", async () => {
  const { prisma } = createPrismaStub();
  const server = await startServer(prisma);

  try {
    const error = await waitForConnectionRejection(connect(server.url));

    assert.equal(error.message, "Unauthorized.");
  } finally {
    await server.close();
  }
});

test("socket connection is rejected for an expired token", async () => {
  const { prisma } = createPrismaStub();
  const user = await prisma.user.create({
    data: {
      email: "expired@example.com",
      name: "Expired Example",
      passwordHash: "hashed-password",
    },
  });
  const token = createAccessToken(user, { expiresIn: -1 });
  const server = await startServer(prisma);

  try {
    const error = await waitForConnectionRejection(
      connect(server.url, {
        query: { token },
      })
    );

    assert.equal(error.message, "Unauthorized.");
  } finally {
    await server.close();
  }
});

test("socket connection emits connected with user data for a query token", async () => {
  const { prisma } = createPrismaStub();
  const user = await prisma.user.create({
    data: {
      email: "sam@example.com",
      name: "Sam Example",
      passwordHash: "hashed-password",
    },
  });
  const token = createAccessToken(user);
  const server = await startServer(prisma);

  try {
    const payload = await waitForConnectedEvent(
      connect(server.url, {
        query: { token },
      })
    );

    assert.deepEqual(payload, {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
    });
  } finally {
    await server.close();
  }
});

test("socket connection accepts a bearer token header", async () => {
  const { prisma } = createPrismaStub();
  const user = await prisma.user.create({
    data: {
      email: "taylor@example.com",
      name: "Taylor Example",
      passwordHash: "hashed-password",
    },
  });
  const token = createAccessToken(user);
  const server = await startServer(prisma);

  try {
    const payload = await waitForConnectedEvent(
      connect(server.url, {
        extraHeaders: {
          authorization: `Bearer ${token}`,
        },
      })
    );

    assert.deepEqual(payload.user, {
      id: user.id,
      email: user.email,
      name: user.name,
    });
  } finally {
    await server.close();
  }
});

test("socket connection joins an owned project room", async () => {
  const { prisma } = createPrismaStub();
  const user = await prisma.user.create({
    data: {
      email: "owner@example.com",
      name: "Owner Example",
      passwordHash: "hashed-password",
    },
  });
  const project = await prisma.project.create({
    data: {
      name: "Support",
      ownerId: user.id,
    },
  });
  const token = createAccessToken(user);
  const server = await startServer(prisma);
  const socket = connect(server.url, {
    auth: { token },
  });

  try {
    await waitForConnection(socket);
    const payload = await joinProject(socket, project.id);

    assert.deepEqual(payload, { ok: true });
  } finally {
    socket.close();
    await server.close();
  }
});

test("socket connection leaves a project room cleanly", async () => {
  const { prisma } = createPrismaStub();
  const user = await prisma.user.create({
    data: {
      email: "leave@example.com",
      name: "Leave Example",
      passwordHash: "hashed-password",
    },
  });
  const project = await prisma.project.create({
    data: {
      name: "Workspace",
      ownerId: user.id,
    },
  });
  const token = createAccessToken(user);
  const server = await startServer(prisma);
  const socket = connect(server.url, {
    auth: { token },
  });
  let receivedEvent = false;

  socket.on("ticket:created", () => {
    receivedEvent = true;
  });

  try {
    await waitForConnection(socket);
    assert.deepEqual(await joinProject(socket, project.id), { ok: true });
    assert.deepEqual(await leaveProject(socket, project.id), { ok: true });

    emitTicketCreated(server.socketServer, {
      projectId: project.id,
      ticket: {
        id: "ticket-leave",
        title: "Confirm cleanup",
        description: null,
        acceptanceCriteria: [],
        status: "todo",
        priority: "low",
        projectId: project.id,
        assigneeId: null,
        assignee: null,
        createdAt: new Date("2026-04-29T12:00:00.000Z"),
        updatedAt: new Date("2026-04-29T12:00:00.000Z"),
      },
    });

    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });

    assert.equal(receivedEvent, false);
  } finally {
    socket.close();
    await server.close();
  }
});

test("socket connection rejects unauthorized project rooms", async () => {
  const { prisma } = createPrismaStub();
  const owner = await prisma.user.create({
    data: {
      email: "owner-two@example.com",
      name: "Owner Two",
      passwordHash: "hashed-password",
    },
  });
  const otherUser = await prisma.user.create({
    data: {
      email: "viewer@example.com",
      name: "Viewer Example",
      passwordHash: "hashed-password",
    },
  });
  const project = await prisma.project.create({
    data: {
      name: "Private",
      ownerId: owner.id,
    },
  });
  const token = createAccessToken(otherUser);
  const server = await startServer(prisma);
  const socket = connect(server.url, {
    auth: { token },
  });

  try {
    await waitForConnection(socket);
    const payload = await joinProject(socket, project.id);

    assert.deepEqual(payload, { ok: false, error: "Not found." });
  } finally {
    socket.close();
    await server.close();
  }
});

test("ticket broadcasts reach joined project clients only", async () => {
  const { prisma } = createPrismaStub();
  const user = await prisma.user.create({
    data: {
      email: "rooms@example.com",
      name: "Rooms Example",
      passwordHash: "hashed-password",
    },
  });
  const project = await prisma.project.create({
    data: {
      name: "Roadmap",
      ownerId: user.id,
    },
  });
  const token = createAccessToken(user);
  const server = await startServer(prisma);
  const firstSocket = connect(server.url, {
    auth: { token },
  });
  const secondSocket = connect(server.url, {
    auth: { token },
  });
  const unjoinedSocket = connect(server.url, {
    auth: { token },
  });
  let unjoinedReceivedEvent = false;

  unjoinedSocket.on("ticket:created", () => {
    unjoinedReceivedEvent = true;
  });

  try {
    await Promise.all([
      waitForConnection(firstSocket),
      waitForConnection(secondSocket),
      waitForConnection(unjoinedSocket),
    ]);

    assert.deepEqual(await joinProject(firstSocket, project.id), { ok: true });
    assert.deepEqual(await joinProject(secondSocket, project.id), { ok: true });

    const firstEvent = waitForSocketEvent(firstSocket, "ticket:created");
    const secondEvent = waitForSocketEvent(secondSocket, "ticket:created");
    const payload = {
      projectId: project.id,
      ticket: {
        id: "ticket-1",
        title: "Review release notes",
        description: "Confirm scope for launch.",
        acceptanceCriteria: ["Release notes match approved scope"],
        status: "todo",
        priority: "medium",
        projectId: project.id,
        assigneeId: null,
        assignee: null,
        createdAt: "2026-04-29T12:00:00.000Z",
        updatedAt: "2026-04-29T12:00:00.000Z",
      },
    };

    emitTicketCreated(server.socketServer, payload);

    assert.deepEqual(await firstEvent, payload);
    assert.deepEqual(await secondEvent, payload);

    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });

    assert.equal(unjoinedReceivedEvent, false);
  } finally {
    firstSocket.close();
    secondSocket.close();
    unjoinedSocket.close();
    await server.close();
  }
});
