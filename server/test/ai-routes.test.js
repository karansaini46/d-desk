import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import jwt from "jsonwebtoken";

import { createApp } from "../dist/app.js";

process.env.JWT_ACCESS_SECRET = "test-access-secret";

const breakdownItems = [
  {
    title: "Create the page structure",
    description: "Build the main layout for the login view.",
    priority: "high",
    acceptanceCriteria: [
      "The page renders username and password inputs.",
      "The form layout works on desktop and mobile widths.",
      "The submit button is visible without scrolling.",
    ],
  },
  {
    title: "Add form validation",
    description: "Validate required fields before submitting.",
    priority: "high",
    acceptanceCriteria: [
      "Empty fields show validation messages.",
      "Invalid email input prevents submission.",
      "Validation messages clear after valid input is entered.",
    ],
  },
  {
    title: "Connect submission",
    description: "Submit credentials to the server endpoint.",
    priority: "medium",
    acceptanceCriteria: [
      "Successful login stores the access token.",
      "Invalid credentials show a server error message.",
      "The submit button is disabled while the request is in progress.",
    ],
  },
];

function createPrismaStub(userId = "user-1") {
  const user = {
    id: userId,
    email: `${userId}@example.com`,
    name: "Test User",
  };

  return {
    user,
    prisma: {
      user: {
        async findUnique({ where }) {
          return where.id === user.id ? user : null;
        },
      },
    },
  };
}

async function startServer({ userId, breakdownTask } = {}) {
  const { prisma, user } = createPrismaStub(userId);
  const app = createApp(prisma);
  app.locals.breakdownTask = breakdownTask ?? (async () => breakdownItems);
  const httpServer = createServer(app);

  await new Promise((resolve) => {
    httpServer.listen(0, "127.0.0.1", resolve);
  });

  const address = httpServer.address();

  assert(address && typeof address === "object");

  return {
    user,
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      await new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });
    },
  };
}

function createAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: "15m" }
  );
}

async function postBreakdown(
  server,
  body,
  token = createAccessToken(server.user)
) {
  return fetch(`${server.url}/ai/breakdown`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("POST /ai/breakdown returns structured sub-tasks", async () => {
  const server = await startServer();

  try {
    const response = await postBreakdown(server, {
      description: "build a login page",
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.length, 3);

    for (const item of body) {
      assert.equal(typeof item.title, "string");
      assert.equal(typeof item.description, "string");
      assert.equal(typeof item.priority, "string");
      assert(Array.isArray(item.acceptanceCriteria));
      assert(item.acceptanceCriteria.length >= 3);
      assert(item.acceptanceCriteria.length <= 5);
    }
  } finally {
    await server.close();
  }
});

test("POST /ai/breakdown validates the description", async () => {
  const server = await startServer({ userId: "validation-user" });

  try {
    const response = await postBreakdown(server, { description: " " });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.deepEqual(body, {
      error: "Invalid request body.",
      fields: {
        description: ["description is required."],
      },
    });
  } finally {
    await server.close();
  }
});

test("POST /ai/breakdown returns 401 without authentication", async () => {
  const server = await startServer({ userId: "auth-user" });

  try {
    const response = await fetch(`${server.url}/ai/breakdown`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({ description: "build a login page" }),
    });
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.error, "Unauthorized.");
  } finally {
    await server.close();
  }
});

test("POST /ai/breakdown returns 500 when breakdown generation fails", async () => {
  const server = await startServer({
    userId: "failure-user",
    breakdownTask: async () => {
      throw new Error("Failed to parse Gemini response");
    },
  });

  try {
    const response = await postBreakdown(server, {
      description: "build a login page",
    });
    const body = await response.json();

    assert.equal(response.status, 500);
    assert.equal(body.error, "AI breakdown failed");
  } finally {
    await server.close();
  }
});

test("POST /ai/breakdown rate limits each authenticated user", async () => {
  const server = await startServer({ userId: "limited-user" });

  try {
    for (let index = 0; index < 10; index += 1) {
      const response = await postBreakdown(server, {
        description: "build a login page",
      });

      assert.equal(response.status, 200);
    }

    const response = await postBreakdown(server, {
      description: "build a login page",
    });
    const body = await response.json();

    assert.equal(response.status, 429);
    assert.equal(body.error, "Too many requests.");
  } finally {
    await server.close();
  }
});
