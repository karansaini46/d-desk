import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { createTestApp, createTestUser, registerUser } from "../test-utils.js";

describe("Auth Integration Tests", () => {
  let app: Express;

  beforeEach(async () => {
    app = await createTestApp();
  });

  afterEach(async () => {
    // Cleanup is handled by setup.ts
  });

  describe("POST /auth/register", () => {
    it("should register a new user successfully", async () => {
      const userData = {
        name: "John Doe",
        email: "john@example.com",
        password: "SecurePassword123!",
      };

      const response = await request(app)
        .post("/auth/register")
        .send(userData)
        .expect(201);

      expect(response.body.user).toBeDefined();
      expect(response.body.user.email).toBe(userData.email);
      expect(response.body.user.name).toBe(userData.name);
      expect(response.body.user.passwordHash).toBeUndefined();
      expect(response.body.tokens.accessToken).toBeDefined();
      expect(response.body.tokens.refreshToken).toBeUndefined();

      // Check refresh token cookie
      const setCookieHeader = response.headers["set-cookie"];
      expect(setCookieHeader).toBeDefined();
      const refreshCookie = (setCookieHeader as unknown as string[])?.find(
        (cookie: string) => cookie.startsWith("refresh_token")
      );
      expect(refreshCookie).toBeDefined();
      expect(refreshCookie).toContain("HttpOnly");
      expect(refreshCookie).toContain("SameSite=Lax");
      expect(refreshCookie).toContain("Path=/auth");
    });

    it("should surface the real server error when token creation fails", async () => {
      const previousRefreshSecret = process.env.JWT_REFRESH_SECRET;
      delete process.env.JWT_REFRESH_SECRET;

      try {
        const response = await request(app)
          .post("/auth/register")
          .send({
            name: "Broken Secret",
            email: "broken-secret@example.com",
            password: "SecurePassword123!",
          })
          .expect(500);

        expect(response.body.error).toBe(
          "JWT_REFRESH_SECRET must be set before using auth endpoints."
        );
      } finally {
        if (previousRefreshSecret === undefined) {
          delete process.env.JWT_REFRESH_SECRET;
        } else {
          process.env.JWT_REFRESH_SECRET = previousRefreshSecret;
        }
      }
    });

    it("should return 409 for duplicate email", async () => {
      const userData = {
        name: "Jane Doe",
        email: "jane@example.com",
        password: "SecurePassword123!",
      };

      // Register first user
      await request(app).post("/auth/register").send(userData).expect(201);

      // Try to register with same email
      const response = await request(app)
        .post("/auth/register")
        .send(userData)
        .expect(409);

      expect(response.body.error).toBe(
        "A user with that email already exists."
      );
    });

    it("should return 400 for invalid request body", async () => {
      const invalidCases = [
        {
          body: { name: "John", email: "john@example.com" },
          expectedError: "password is required.",
        },
        {
          body: { name: "John", password: "password123" },
          expectedError: "email is required.",
        },
        {
          body: { email: "john@example.com", password: "password123" },
          expectedError: "name is required.",
        },
        {
          body: {
            name: "",
            email: "john@example.com",
            password: "password123",
          },
          expectedError: "name is required.",
        },
        {
          body: { name: "John", email: "", password: "password123" },
          expectedError: "email is required.",
        },
        {
          body: { name: "John", email: "john@example.com", password: "" },
          expectedError: "password is required.",
        },
      ];

      for (const testCase of invalidCases) {
        const response = await request(app)
          .post("/auth/register")
          .send(testCase.body)
          .expect(400);

        expect(response.body.error).toBe("Invalid request body.");
        expect(response.body.fields).toBeDefined();
      }
    });
  });

  describe("POST /auth/login", () => {
    beforeEach(async () => {
      // Create a test user for login tests
      await createTestUser({
        email: "test@example.com",
        name: "Test User",
        password: "TestPassword123!",
      });
    });

    it("should login successfully with valid credentials", async () => {
      const loginData = {
        email: "test@example.com",
        password: "TestPassword123!",
      };

      const response = await request(app)
        .post("/auth/login")
        .send(loginData)
        .expect(200);

      expect(response.body.user.email).toBe(loginData.email);
      expect(response.body.user.name).toBe("Test User");
      expect(response.body.user.passwordHash).toBeUndefined();
      expect(response.body.tokens.accessToken).toBeDefined();
      expect(response.body.tokens.refreshToken).toBeUndefined();

      // Check refresh token cookie
      const setCookieHeader = response.headers["set-cookie"];
      expect(setCookieHeader).toBeDefined();
      const refreshCookie = (setCookieHeader as unknown as string[])?.find(
        (cookie: string) => cookie.startsWith("refresh_token")
      );
      expect(refreshCookie).toBeDefined();
    });

    it("should return 401 for invalid email", async () => {
      const response = await request(app)
        .post("/auth/login")
        .send({
          email: "nonexistent@example.com",
          password: "TestPassword123!",
        })
        .expect(401);

      expect(response.body.error).toBe("Invalid email or password.");
    });

    it("should return 401 for invalid password", async () => {
      const response = await request(app)
        .post("/auth/login")
        .send({
          email: "test@example.com",
          password: "WrongPassword123!",
        })
        .expect(401);

      expect(response.body.error).toBe("Invalid email or password.");
    });

    it("should return 400 for invalid request body", async () => {
      const response = await request(app)
        .post("/auth/login")
        .send({ email: "test@example.com" })
        .expect(400);

      expect(response.body.error).toBe("Invalid request body.");
    });
  });

  describe("POST /auth/refresh", () => {
    let refreshTokenCookie: string;

    beforeEach(async () => {
      const authResult = await registerUser(app, {
        email: "refresh@example.com",
        name: "Refresh User",
        password: "RefreshPassword123!",
      });
      refreshTokenCookie = authResult.refreshTokenCookie || "";
    });

    it("should refresh access token with valid refresh token", async () => {
      const response = await request(app)
        .post("/auth/refresh")
        .set("Cookie", refreshTokenCookie)
        .expect(200);

      expect(response.body.user.email).toBe("refresh@example.com");
      expect(response.body.tokens.accessToken).toBeDefined();
      expect(response.body.tokens.refreshToken).toBeUndefined();

      // Check that new refresh token cookie is set
      const setCookieHeader = response.headers["set-cookie"];
      expect(setCookieHeader).toBeDefined();
      const newRefreshCookie = (setCookieHeader as unknown as string[])?.find(
        (cookie: string) => cookie.startsWith("refresh_token")
      );
      expect(newRefreshCookie).toBeDefined();
      expect(newRefreshCookie).not.toBe(refreshTokenCookie);
    });

    it("should return 403 without refresh token", async () => {
      const response = await request(app).post("/auth/refresh").expect(403);

      expect(response.body.error).toBe("Forbidden.");
    });

    it("should return 403 with invalid refresh token", async () => {
      const response = await request(app)
        .post("/auth/refresh")
        .set("Cookie", "refresh_token=invalid_token")
        .expect(403);

      expect(response.body.error).toBe("Forbidden.");
    });

    it("should return 403 when trying to reuse a refresh token", async () => {
      // First refresh should succeed
      await request(app)
        .post("/auth/refresh")
        .set("Cookie", refreshTokenCookie)
        .expect(200);

      // Second refresh with same token should fail
      const response = await request(app)
        .post("/auth/refresh")
        .set("Cookie", refreshTokenCookie)
        .expect(403);

      expect(response.body.error).toBe("Forbidden.");
    });
  });

  describe("POST /auth/logout", () => {
    let refreshTokenCookie: string;

    beforeEach(async () => {
      const authResult = await registerUser(app, {
        email: "logout@example.com",
        name: "Logout User",
        password: "LogoutPassword123!",
      });
      refreshTokenCookie = authResult.refreshTokenCookie || "";
    });

    it("should logout successfully and clear refresh token", async () => {
      const response = await request(app)
        .post("/auth/logout")
        .set("Cookie", refreshTokenCookie)
        .expect(204);

      expect(response.body).toEqual({});
      expect(response.headers["set-cookie"]).toBeDefined();
      const clearedCookie = (
        response.headers["set-cookie"] as unknown as string[]
      )?.find(
        (cookie: string) =>
          cookie.includes("refresh_token=;") ||
          cookie.includes("refresh_token=;")
      );
      expect(clearedCookie).toBeDefined();
    });

    it("should logout successfully even without refresh token", async () => {
      const response = await request(app).post("/auth/logout").expect(204);

      expect(response.body).toEqual({});
    });
  });

  describe("GET /auth/me", () => {
    let accessToken: string;

    beforeEach(async () => {
      const authResult = await registerUser(app, {
        email: "me@example.com",
        name: "Me User",
        password: "MePassword123!",
      });
      accessToken = authResult.accessToken;
    });

    it("should return current user with valid access token", async () => {
      const response = await request(app)
        .get("/auth/me")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.user.email).toBe("me@example.com");
      expect(response.body.user.name).toBe("Me User");
      expect(response.body.user.passwordHash).toBeUndefined();
    });

    it("should return 401 without access token", async () => {
      const response = await request(app).get("/auth/me").expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });

    it("should return 401 with invalid access token", async () => {
      const response = await request(app)
        .get("/auth/me")
        .set("Authorization", "Bearer invalid_token")
        .expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });

    it("should return 401 with malformed authorization header", async () => {
      const response = await request(app)
        .get("/auth/me")
        .set("Authorization", "InvalidFormat token")
        .expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });
  });

  describe("Protected Routes", () => {
    it("should allow access to protected routes with valid token", async () => {
      const authResult = await registerUser(app, {
        email: "protected@example.com",
        name: "Protected User",
        password: "ProtectedPassword123!",
      });

      // Test accessing a protected route (we'll use /auth/me as an example)
      const response = await request(app)
        .get("/auth/me")
        .set("Authorization", `Bearer ${authResult.accessToken}`)
        .expect(200);

      expect(response.body.user.email).toBe("protected@example.com");
    });

    it("should reject access to protected routes without token", async () => {
      // Try to access a protected route without authentication
      const response = await request(app).get("/auth/me").expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });
  });
});
