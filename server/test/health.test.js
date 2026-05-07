import assert from "node:assert/strict";
import test from "node:test";

import app, { getHealth } from "../dist/app.js";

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
