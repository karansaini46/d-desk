import assert from "node:assert/strict";
import test from "node:test";

import jwt from "jsonwebtoken";

import { getCurrentUser, login, register } from "../dist/auth.js";
import { requireAuth } from "../dist/auth-middleware.js";

process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
process.env.JWT_ACCESS_EXPIRES_IN = "15m";
process.env.JWT_REFRESH_EXPIRES_IN = "7d";
process.env.BCRYPT_SALT_ROUNDS = "4";

function createPrismaStub() {
  const users = [];

  return {
    users,
    prisma: {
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
          if (where.email) {
            return users.find((user) => user.email === where.email) ?? null;
          }

          if (where.id) {
            return users.find((user) => user.id === where.id) ?? null;
          }

          return null;
        },
      },
    },
  };
}

function createMockResponse() {
  return {
    body: undefined,
    statusCode: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function createMockRequest(body, prisma) {
  return {
    app: {
      locals: {
        prisma,
      },
    },
    body,
  };
}

function createMockAuthRequest({ authorization, prisma, user }) {
  return {
    app: {
      locals: {
        prisma,
      },
    },
    get(name) {
      if (name.toLowerCase() === "authorization") {
        return authorization;
      }

      return undefined;
    },
    user,
  };
}

test("POST /auth/register returns 201 and a JWT pair", async () => {
  const { prisma, users } = createPrismaStub();
  const request = createMockRequest(
    {
      name: "Casey Example",
      email: "casey@example.com",
      password: "SuperSecret123!",
    },
    prisma
  );
  const response = createMockResponse();

  await register(request, response);

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.user.email, "casey@example.com");
  assert.equal(typeof response.body.tokens.accessToken, "string");
  assert.equal(typeof response.body.tokens.refreshToken, "string");

  const accessPayload = jwt.verify(
    response.body.tokens.accessToken,
    process.env.JWT_ACCESS_SECRET
  );
  const refreshPayload = jwt.verify(
    response.body.tokens.refreshToken,
    process.env.JWT_REFRESH_SECRET
  );

  assert.equal(accessPayload.email, "casey@example.com");
  assert.equal(refreshPayload.email, "casey@example.com");
  assert.notEqual(users[0].passwordHash, "SuperSecret123!");
  assert.equal(response.body.user.passwordHash, undefined);
});

test("POST /auth/login returns 401 for a wrong password", async () => {
  const { prisma } = createPrismaStub();

  await register(
    createMockRequest(
      {
        name: "Jordan Example",
        email: "jordan@example.com",
        password: "CorrectHorseBatteryStaple",
      },
      prisma
    ),
    createMockResponse()
  );

  const response = createMockResponse();

  await login(
    createMockRequest(
      {
        email: "jordan@example.com",
        password: "wrong-password",
      },
      prisma
    ),
    response
  );

  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.body, { error: "Invalid email or password." });
});

test("POST /auth/login returns 200 and a JWT pair for valid credentials", async () => {
  const { prisma } = createPrismaStub();

  await register(
    createMockRequest(
      {
        name: "Taylor Example",
        email: "taylor@example.com",
        password: "ValidPassword123!",
      },
      prisma
    ),
    createMockResponse()
  );

  const response = createMockResponse();

  await login(
    createMockRequest(
      {
        email: "taylor@example.com",
        password: "ValidPassword123!",
      },
      prisma
    ),
    response
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.user.email, "taylor@example.com");
  assert.equal(typeof response.body.tokens.accessToken, "string");
  assert.equal(typeof response.body.tokens.refreshToken, "string");
});

test("auth middleware returns 401 without a Bearer token", async () => {
  const { prisma } = createPrismaStub();
  const request = createMockAuthRequest({ prisma });
  const response = createMockResponse();
  let nextCalled = false;

  await requireAuth(request, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.body, { error: "Unauthorized." });
});

test("auth middleware returns 401 for an expired access token", async () => {
  const { prisma } = createPrismaStub();
  const expiredToken = jwt.sign(
    {
      sub: "user-1",
      email: "expired@example.com",
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: -1 }
  );
  const request = createMockAuthRequest({
    authorization: `Bearer ${expiredToken}`,
    prisma,
  });
  const response = createMockResponse();
  let nextCalled = false;

  await requireAuth(request, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.body, { error: "Unauthorized." });
});

test("auth middleware populates req.user for a valid access token", async () => {
  const { prisma } = createPrismaStub();
  const user = await prisma.user.create({
    data: {
      email: "sam@example.com",
      name: "Sam Example",
      passwordHash: "hashed-password",
    },
  });
  const accessToken = jwt.sign(
    {
      sub: user.id,
      email: user.email,
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: "15m" }
  );
  const request = createMockAuthRequest({
    authorization: `Bearer ${accessToken}`,
    prisma,
  });
  const response = createMockResponse();
  let nextCalled = false;

  await requireAuth(request, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(response.statusCode, undefined);
  assert.deepEqual(request.user, {
    id: user.id,
    email: user.email,
    name: user.name,
  });
});

test("GET /auth/me returns the authenticated user", () => {
  const response = createMockResponse();
  const request = createMockAuthRequest({
    prisma: createPrismaStub().prisma,
    user: {
      id: "user-1",
      email: "sam@example.com",
      name: "Sam Example",
    },
  });

  getCurrentUser(request, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, {
    user: {
      id: "user-1",
      email: "sam@example.com",
      name: "Sam Example",
    },
  });
});
