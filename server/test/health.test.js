import assert from "node:assert/strict";
import test from "node:test";

import request from "supertest";

import app, { createApp, getHealth, getReadiness } from "../dist/app.js";

const readyAuthSchemaColumns = [
  { tableName: "User", columnName: "id" },
  { tableName: "User", columnName: "passwordHash" },
  { tableName: "RefreshToken", columnName: "id" },
  { tableName: "RefreshToken", columnName: "tokenHash" },
];

function createPrismaReadinessStub(rows) {
  return {
    async $queryRawUnsafe() {
      return rows;
    },
  };
}

function createMockAppRequest(prisma) {
  return {
    app: {
      locals: {
        prisma,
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

test("GET /health returns 200 JSON", async () => {
  let statusCode;
  let body;

  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };

  await getHealth({}, response);

  assert.equal(statusCode, 200);
  assert.deepEqual(body, { status: "ok" });
});

test("app registers GET /health", () => {
  const healthRoute = app.router.stack.find(
    (layer) => layer.route?.path === "/health"
  );

  assert(healthRoute);
  assert.equal(healthRoute.route.methods.get, true);
});

test("GET /ready returns 200 when auth schema is available", async () => {
  const request = createMockAppRequest(
    createPrismaReadinessStub(readyAuthSchemaColumns)
  );
  const response = createMockResponse();

  await getReadiness(request, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { status: "ready" });
});

test("GET /ready returns 503 when auth schema is missing", async () => {
  const request = createMockAppRequest(
    createPrismaReadinessStub([
      { tableName: "User", columnName: "id" },
      { tableName: "RefreshToken", columnName: "id" },
    ])
  );
  const response = createMockResponse();

  await getReadiness(request, response);

  assert.equal(response.statusCode, 503);
  assert.equal(response.body.status, "unavailable");
  assert.equal(response.body.error, "Database schema is not ready.");
  assert.deepEqual(response.body.missingSchema, [
    "User.passwordHash",
    "RefreshToken.tokenHash",
  ]);
});

test("GET /ready returns 503 when the database check fails", async () => {
  const request = createMockAppRequest({
    async $queryRawUnsafe() {
      throw new Error("connection failed");
    },
  });
  const response = createMockResponse();

  await getReadiness(request, response);

  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, {
    status: "unavailable",
    error: "Database readiness check failed.",
  });
});

test("app returns credentialed CORS headers for configured origins", async () => {
  const previousOrigins = process.env.CORS_ALLOWED_ORIGINS;

  process.env.CORS_ALLOWED_ORIGINS = "https://d-desk.example";

  try {
    const response = await request(createApp({}))
      .options("/projects")
      .set("Origin", "https://d-desk.example")
      .expect(204);

    assert.equal(
      response.headers["access-control-allow-origin"],
      "https://d-desk.example"
    );
    assert.equal(response.headers["access-control-allow-credentials"], "true");
  } finally {
    if (previousOrigins === undefined) {
      delete process.env.CORS_ALLOWED_ORIGINS;
    } else {
      process.env.CORS_ALLOWED_ORIGINS = previousOrigins;
    }
  }
});
