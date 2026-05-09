import assert from "node:assert/strict";
import test from "node:test";

import jwt from "jsonwebtoken";

import {
  getCurrentUser,
  login,
  logout,
  refresh,
  register,
} from "../dist/auth.js";
import { requireAuth } from "../dist/auth-middleware.js";

process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
process.env.JWT_ACCESS_EXPIRES_IN = "15m";
process.env.JWT_REFRESH_EXPIRES_IN = "7d";
process.env.BCRYPT_SALT_ROUNDS = "4";

function createPrismaStub() {
  const users = [];
  const refreshTokens = [];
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
        if (where.email) {
          return users.find((user) => user.email === where.email) ?? null;
        }

        if (where.id) {
          return users.find((user) => user.id === where.id) ?? null;
        }

        return null;
      },
    },
    refreshToken: {
      async create({ data }) {
        const refreshToken = {
          id: `refresh-token-${refreshTokens.length + 1}`,
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          revokedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        refreshTokens.push(refreshToken);

        return refreshToken;
      },
      async findUnique({ where, include }) {
        const refreshToken =
          refreshTokens.find((token) => token.tokenHash === where.tokenHash) ??
          refreshTokens.find((token) => token.id === where.id) ??
          null;

        if (!refreshToken) {
          return null;
        }

        if (include?.user) {
          return {
            ...refreshToken,
            user: users.find((user) => user.id === refreshToken.userId) ?? null,
          };
        }

        return refreshToken;
      },
      async updateMany({ where, data }) {
        const refreshToken = refreshTokens.find(
          (token) =>
            (where.id === undefined || token.id === where.id) &&
            (where.tokenHash === undefined ||
              token.tokenHash === where.tokenHash) &&
            (where.revokedAt === undefined ||
              token.revokedAt === where.revokedAt)
        );

        if (!refreshToken) {
          return { count: 0 };
        }

        Object.assign(refreshToken, data, { updatedAt: new Date() });

        return { count: 1 };
      },
    },
    async $transaction(callback) {
      return callback(prisma);
    },
  };

  return {
    users,
    refreshTokens,
    prisma,
  };
}

function createMockResponse() {
  return {
    body: undefined,
    cookies: {},
    statusCode: undefined,
    cookie(name, value, options) {
      this.cookies[name] = { value, options };
      return this;
    },
    clearCookie(name, options) {
      this.cookies[name] = { value: "", options, cleared: true };
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function createMockRequest(body, prisma, headers = {}) {
  return {
    app: {
      locals: {
        prisma,
      },
    },
    body,
    get(name) {
      return headers[name.toLowerCase()];
    },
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

function getRefreshTokenCookie(response) {
  return response.cookies.refresh_token;
}

function createRefreshCookieHeader(refreshToken) {
  return {
    cookie: `refresh_token=${encodeURIComponent(refreshToken)}`,
  };
}

test("POST /auth/register returns 201, an access token, and an httpOnly refresh cookie", async () => {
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
  assert.equal(response.body.tokens.refreshToken, undefined);

  const accessPayload = jwt.verify(
    response.body.tokens.accessToken,
    process.env.JWT_ACCESS_SECRET
  );
  const refreshTokenCookie = getRefreshTokenCookie(response);
  const refreshPayload = jwt.verify(
    refreshTokenCookie.value,
    process.env.JWT_REFRESH_SECRET
  );

  assert.equal(accessPayload.email, "casey@example.com");
  assert.equal(refreshPayload.email, "casey@example.com");
  assert.equal(refreshTokenCookie.options.httpOnly, true);
  assert.equal(refreshTokenCookie.options.sameSite, "lax");
  assert.equal(refreshTokenCookie.options.path, "/auth");
  assert.equal(refreshTokenCookie.options.secure, false);
  assert.notEqual(users[0].passwordHash, "SuperSecret123!");
  assert.equal(response.body.user.passwordHash, undefined);
});

test("POST /auth/register uses production refresh cookie settings", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousCookiePath = process.env.REFRESH_TOKEN_COOKIE_PATH;
  const { prisma } = createPrismaStub();
  const request = createMockRequest(
    {
      name: "Prod Example",
      email: "prod@example.com",
      password: "SuperSecret123!",
    },
    prisma
  );
  const response = createMockResponse();

  process.env.NODE_ENV = "production";
  delete process.env.REFRESH_TOKEN_COOKIE_PATH;

  try {
    await register(request, response);

    const refreshTokenCookie = getRefreshTokenCookie(response);

    assert.equal(refreshTokenCookie.options.sameSite, "none");
    assert.equal(refreshTokenCookie.options.secure, true);
    assert.equal(refreshTokenCookie.options.path, "/");
  } finally {
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }

    if (previousCookiePath === undefined) {
      delete process.env.REFRESH_TOKEN_COOKIE_PATH;
    } else {
      process.env.REFRESH_TOKEN_COOKIE_PATH = previousCookiePath;
    }
  }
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

test("POST /auth/login returns 200, an access token, and an httpOnly refresh cookie", async () => {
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
  assert.equal(response.body.tokens.refreshToken, undefined);
  assert.equal(typeof getRefreshTokenCookie(response).value, "string");
  assert.equal(getRefreshTokenCookie(response).options.httpOnly, true);
});

test("POST /auth/refresh returns a new access token and rotates the refresh cookie", async () => {
  const { prisma } = createPrismaStub();
  const registerResponse = createMockResponse();

  await register(
    createMockRequest(
      {
        name: "Riley Example",
        email: "riley@example.com",
        password: "ValidPassword123!",
      },
      prisma
    ),
    registerResponse
  );

  const response = createMockResponse();
  const refreshToken = getRefreshTokenCookie(registerResponse).value;

  await refresh(
    createMockRequest({}, prisma, createRefreshCookieHeader(refreshToken)),
    response
  );

  assert.equal(response.statusCode, 200);
  assert.equal(typeof response.body.tokens.accessToken, "string");
  assert.equal(response.body.tokens.refreshToken, undefined);
  assert.equal(typeof getRefreshTokenCookie(response).value, "string");
  assert.notEqual(getRefreshTokenCookie(response).value, refreshToken);
});

test("POST /auth/refresh rejects an old refresh token after rotation", async () => {
  const { prisma } = createPrismaStub();
  const registerResponse = createMockResponse();

  await register(
    createMockRequest(
      {
        name: "Morgan Example",
        email: "morgan@example.com",
        password: "ValidPassword123!",
      },
      prisma
    ),
    registerResponse
  );

  const oldRefreshToken = getRefreshTokenCookie(registerResponse).value;
  const firstRefreshResponse = createMockResponse();

  await refresh(
    createMockRequest({}, prisma, createRefreshCookieHeader(oldRefreshToken)),
    firstRefreshResponse
  );

  const secondRefreshResponse = createMockResponse();

  await refresh(
    createMockRequest({}, prisma, createRefreshCookieHeader(oldRefreshToken)),
    secondRefreshResponse
  );

  assert.equal(firstRefreshResponse.statusCode, 200);
  assert.equal(secondRefreshResponse.statusCode, 403);
  assert.deepEqual(secondRefreshResponse.body, { error: "Forbidden." });
});

test("POST /auth/refresh returns 403 without a refresh token", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await refresh(createMockRequest({}, prisma), response);

  assert.equal(response.statusCode, 403);
  assert.deepEqual(response.body, { error: "Forbidden." });
});

test("POST /auth/refresh returns 403 for an invalid refresh token", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await refresh(
    createMockRequest(
      {},
      prisma,
      createRefreshCookieHeader("invalid-refresh-token")
    ),
    response
  );

  assert.equal(response.statusCode, 403);
  assert.deepEqual(response.body, { error: "Forbidden." });
});

test("POST /auth/logout revokes the refresh token and clears the cookie", async () => {
  const { prisma, refreshTokens } = createPrismaStub();
  const registerResponse = createMockResponse();

  await register(
    createMockRequest(
      {
        name: "Avery Example",
        email: "avery@example.com",
        password: "ValidPassword123!",
      },
      prisma
    ),
    registerResponse
  );

  const refreshToken = getRefreshTokenCookie(registerResponse).value;
  const response = createMockResponse();

  await logout(
    createMockRequest({}, prisma, createRefreshCookieHeader(refreshToken)),
    response
  );

  assert.equal(response.statusCode, 204);
  assert.equal(response.body, undefined);
  assert.equal(getRefreshTokenCookie(response).cleared, true);
  assert.equal(getRefreshTokenCookie(response).options.path, "/auth");
  assert.ok(refreshTokens[0].revokedAt instanceof Date);

  const refreshResponse = createMockResponse();

  await refresh(
    createMockRequest({}, prisma, createRefreshCookieHeader(refreshToken)),
    refreshResponse
  );

  assert.equal(refreshResponse.statusCode, 403);
});

test("POST /auth/logout clears the production refresh cookie path", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousCookiePath = process.env.REFRESH_TOKEN_COOKIE_PATH;
  const { prisma } = createPrismaStub();

  process.env.NODE_ENV = "production";
  delete process.env.REFRESH_TOKEN_COOKIE_PATH;

  try {
    const registerResponse = createMockResponse();

    await register(
      createMockRequest(
        {
          name: "Proxy Example",
          email: "proxy@example.com",
          password: "ValidPassword123!",
        },
        prisma
      ),
      registerResponse
    );

    const refreshToken = getRefreshTokenCookie(registerResponse).value;
    const response = createMockResponse();

    await logout(
      createMockRequest({}, prisma, createRefreshCookieHeader(refreshToken)),
      response
    );

    assert.equal(response.statusCode, 204);
    assert.equal(getRefreshTokenCookie(response).cleared, true);
    assert.equal(getRefreshTokenCookie(response).options.path, "/");
  } finally {
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }

    if (previousCookiePath === undefined) {
      delete process.env.REFRESH_TOKEN_COOKIE_PATH;
    } else {
      process.env.REFRESH_TOKEN_COOKIE_PATH = previousCookiePath;
    }
  }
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
