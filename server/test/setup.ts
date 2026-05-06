import { beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { execSync } from "node:child_process";

// Test database configuration
const TEST_DATABASE_URL =
  process.env.DATABASE_URL?.replace(/\/[^\/]+$/, "/test_supportdesk") ||
  "postgresql://supportdesk:supportdesk@localhost:5433/test_supportdesk?schema=public";

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
process.env.JWT_ACCESS_EXPIRES_IN = "15m";
process.env.JWT_REFRESH_EXPIRES_IN = "7d";
process.env.BCRYPT_SALT_ROUNDS = "4";

export const testPrisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: TEST_DATABASE_URL,
  }),
});

beforeAll(async () => {
  // Create test database if it doesn't exist
  try {
    await testPrisma.$connect();
    console.log("Connected to test database");
  } catch (error) {
    console.error("Failed to connect to test database:", error);
    throw error;
  }

  // Run migrations
  try {
    execSync("npx prisma migrate deploy --schema ./prisma/schema.prisma", {
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
      stdio: "inherit",
    });
  } catch {
    console.log("Migrations may already exist or failed to run");
  }
});

afterAll(async () => {
  await testPrisma.$disconnect();
});

beforeEach(async () => {
  // Clean database before each test
  await cleanupDatabase();
});

afterEach(async () => {
  // Clean database after each test
  await cleanupDatabase();
});

async function cleanupDatabase() {
  // Delete in order to respect foreign key constraints
  await testPrisma.refreshToken.deleteMany();
  await testPrisma.projectChatMessage.deleteMany();
  await testPrisma.projectInvitation.deleteMany();
  await testPrisma.projectMember.deleteMany();
  await testPrisma.ticket.deleteMany();
  await testPrisma.project.deleteMany();
  await testPrisma.user.deleteMany();
}
