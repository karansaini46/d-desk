import { describe, expect, it, vi } from "vitest";

vi.unmock("@/lib/api");

const { resolveApiBaseUrl } = await import("@/lib/api");

describe("resolveApiBaseUrl", () => {
  it("uses an explicitly configured API URL", () => {
    expect(
      resolveApiBaseUrl({
        PROD: true,
        VITE_API_URL: "https://api.example.com",
      })
    ).toBe("https://api.example.com");
  });

  it("uses the Vercel API proxy in production when no API URL is configured", () => {
    expect(resolveApiBaseUrl({ PROD: true })).toBe("/api");
    expect(resolveApiBaseUrl({ PROD: true, VITE_API_URL: "   " })).toBe("/api");
  });

  it("uses same-origin routes in development when no API URL is configured", () => {
    expect(resolveApiBaseUrl({ PROD: false })).toBeUndefined();
  });
});
