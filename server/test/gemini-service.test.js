import assert from "node:assert/strict";
import test from "node:test";

import { parseTaskBreakdownResponse } from "../dist/services/gemini.service.js";

const validBreakdown = [
  {
    title: "Create the page structure",
    description: "Build the main layout for the login view.",
    priority: "high",
    acceptanceCriteria: ["The page renders username and password inputs."],
  },
  {
    title: "Add form validation",
    description: "Validate required fields before submitting.",
    priority: "high",
    acceptanceCriteria: ["Empty fields show validation messages."],
  },
  {
    title: "Connect submission",
    description: "Submit credentials to the server endpoint.",
    priority: "medium",
    acceptanceCriteria: ["Successful login stores the access token."],
  },
];

test("parses a valid Gemini task breakdown response", () => {
  const parsed = parseTaskBreakdownResponse(JSON.stringify(validBreakdown));

  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].title, "Create the page structure");
  assert.deepEqual(parsed[2].acceptanceCriteria, [
    "Successful login stores the access token.",
  ]);
});

test("parses a fenced Gemini task breakdown response", () => {
  const parsed = parseTaskBreakdownResponse(
    `\`\`\`json\n${JSON.stringify(validBreakdown)}\n\`\`\``
  );

  assert.equal(parsed.length, 3);
});

test("throws a clear error for malformed Gemini responses", () => {
  assert.throws(
    () => parseTaskBreakdownResponse("not json"),
    /Failed to parse Gemini response/
  );
});
