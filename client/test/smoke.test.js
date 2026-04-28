import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

test("client entrypoint exists", () => {
  assert.equal(existsSync(new URL("../src/main.jsx", import.meta.url)), true);
});

