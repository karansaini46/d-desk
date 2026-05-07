import { describe, expect, it } from "vitest";
import App from "../src/App";

describe("client entrypoint", () => {
  it("loads the root component", () => {
    expect(App).toBeTypeOf("function");
  });
});
