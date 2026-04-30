import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import jwt from "jsonwebtoken";
import { io as createClient } from "socket.io-client";

import { createApp } from "../dist/app.js";
import { createSocketServer } from "../dist/socket.js";

process.env.JWT_ACCESS_SECRET = "test-access-secret";

function createPrismaStub() {
  const users = [];
  const prisma = {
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
    prisma,
    users,
  };
}

async function startServer(prisma) {
  const app = createApp(prisma);
  const httpServer = createServer(app);
  const socketServer = createSocketServer(httpServer, prisma);

  await new Promise((resolve) => {
    httpServer.listen(0, "127.0.0.1", resolve);
  });

  const address = httpServer.address();

  assert(address && typeof address === "object");

  return {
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
