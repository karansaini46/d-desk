import request from "supertest";
import bcrypt from "bcrypt";
import { createApp } from "../src/app.js";
import { testPrisma } from "./setup.js";
import type { Express } from "express";

export interface TestUser {
  id: string;
  email: string;
  name: string;
  password: string;
  accessToken?: string;
}

export interface TestProject {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
}

export interface TestTicket {
  id: string;
  title: string;
  description?: string;
  acceptanceCriteria?: string[];
  status: "todo" | "in-progress" | "done";
  priority: "low" | "medium" | "high";
  projectId: string;
  assigneeId?: string;
}

export async function createTestApp(): Promise<Express> {
  const app = createApp(testPrisma);
  return app;
}

export async function createTestUser(
  userData: Partial<TestUser> = {}
): Promise<TestUser> {
  const defaultUser = {
    email: "test@example.com",
    name: "Test User",
    password: "TestPassword123!",
  };

  const userToCreate = { ...defaultUser, ...userData };

  const user = await testPrisma.user.create({
    data: {
      email: userToCreate.email,
      name: userToCreate.name,
      passwordHash: await bcrypt.hash(userToCreate.password, 4),
    },
  });

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    password: userToCreate.password,
  };
}

export async function createTestProject(
  ownerId: string,
  projectData: Partial<TestProject> = {}
): Promise<TestProject> {
  const defaultProject = {
    name: "Test Project",
    description: "A test project",
  };

  const projectToCreate = { ...defaultProject, ...projectData };

  const project = await testPrisma.project.create({
    data: {
      name: projectToCreate.name,
      description: projectToCreate.description,
      ownerId,
    },
  });

  return {
    id: project.id,
    name: project.name,
    description: project.description || undefined,
    ownerId: project.ownerId,
  };
}

export async function createTestTicket(
  projectId: string,
  ticketData: Partial<TestTicket> = {}
): Promise<TestTicket> {
  const defaultTicket = {
    title: "Test Ticket",
    description: "A test ticket",
    acceptanceCriteria: [],
    status: "todo" as const,
    priority: "medium" as const,
  };

  const ticketToCreate = { ...defaultTicket, ...ticketData };

  const ticket = await testPrisma.ticket.create({
    data: {
      title: ticketToCreate.title,
      description: ticketToCreate.description,
      acceptanceCriteria: ticketToCreate.acceptanceCriteria,
      status:
        ticketToCreate.status === "todo"
          ? "TODO"
          : ticketToCreate.status === "in-progress"
            ? "IN_PROGRESS"
            : "DONE",
      priority:
        ticketToCreate.priority === "low"
          ? "LOW"
          : ticketToCreate.priority === "medium"
            ? "MEDIUM"
            : "HIGH",
      projectId,
      assigneeId: ticketToCreate.assigneeId || null,
    },
  });

  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description || undefined,
    acceptanceCriteria: ticket.acceptanceCriteria,
    status:
      ticket.status === "TODO"
        ? "todo"
        : ticket.status === "IN_PROGRESS"
          ? "in-progress"
          : "done",
    priority:
      ticket.priority === "LOW"
        ? "low"
        : ticket.priority === "MEDIUM"
          ? "medium"
          : "high",
    projectId: ticket.projectId,
    assigneeId: ticket.assigneeId || undefined,
  };
}

export async function registerUser(
  app: Express,
  userData: Partial<TestUser> = {}
) {
  const defaultUser = {
    email: "test@example.com",
    name: "Test User",
    password: "TestPassword123!",
  };

  const userToRegister = { ...defaultUser, ...userData };

  const response = await request(app)
    .post("/auth/register")
    .send(userToRegister);

  return {
    user: response.body.user,
    accessToken: response.body.tokens.accessToken,
    refreshTokenCookie: (
      response.headers["set-cookie"] as unknown as string[]
    )?.find((cookie: string) => cookie.startsWith("refresh_token")),
  };
}

export async function loginUser(app: Express, email: string, password: string) {
  const response = await request(app)
    .post("/auth/login")
    .send({ email, password });

  return {
    user: response.body.user,
    accessToken: response.body.tokens.accessToken,
    refreshTokenCookie: (
      response.headers["set-cookie"] as unknown as string[]
    )?.find((cookie: string) => cookie.startsWith("refresh_token")),
  };
}

export function createAuthenticatedRequest(accessToken: string) {
  return {
    Authorization: `Bearer ${accessToken}`,
  };
}
