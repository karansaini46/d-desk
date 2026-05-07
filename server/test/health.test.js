import assert from "node:assert/strict";
import test from "node:test";

import request from "supertest";

import app, { createApp, getHealth } from "../dist/app.js";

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
