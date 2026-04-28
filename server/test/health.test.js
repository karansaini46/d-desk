import test from "node:test";
import assert from "node:assert/strict";
import { getHealth } from "../src/app.js";

test("GET /health returns ok", async () => {
  let body;

  const response = {
    json(payload) {
      body = payload;
    }
  };

  await getHealth({}, response);
  assert.deepEqual(body, { status: "ok" });
});
