import assert from "node:assert/strict";
import test from "node:test";

import { z } from "zod";

import { validateBody } from "../dist/middleware/validate-body.js";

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

test("body validation passes parsed data to the next handler", () => {
  const middleware = validateBody(
    z.object({
      name: z.string().trim().min(1),
    })
  );
  const request = {
    body: {
      name: " Product Roadmap ",
    },
  };
  const response = createMockResponse();
  let nextCalled = false;

  middleware(request, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(response.statusCode, undefined);
  assert.deepEqual(request.body, {
    name: "Product Roadmap",
  });
});

test("body validation returns field errors for invalid data", () => {
  const middleware = validateBody(
    z.object({
      name: z.string().trim().min(1, "name is required."),
    })
  );
  const request = {
    body: {
      name: " ",
    },
  };
  const response = createMockResponse();
  let nextCalled = false;

  middleware(request, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.body, {
    error: "Invalid request body.",
    fields: {
      name: ["name is required."],
    },
  });
});

test("body validation reports root body errors", () => {
  const middleware = validateBody(z.array(z.string()).min(1));
  const request = {
    body: {},
  };
  const response = createMockResponse();
  let nextCalled = false;

  middleware(request, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 400);
  assert.equal(response.body.error, "Invalid request body.");
  assert.equal(Array.isArray(response.body.fields.body), true);
});
