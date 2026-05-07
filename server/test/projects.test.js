import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import jwt from "jsonwebtoken";

import { createApp } from "../dist/app.js";
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
} from "../dist/projects.js";

process.env.JWT_ACCESS_SECRET = "test-access-secret";

function createDate(offset = 0) {
  return new Date(Date.UTC(2026, 3, 29, 12, offset, 0));
}

function createPrismaStub() {
  const users = [
    {
      id: "user-1",
      email: "owner@example.com",
      name: "Owner",
    },
    {
      id: "user-2",
      email: "other@example.com",
      name: "Other",
    },
  ];
  const projects = [
    {
      id: "project-1",
      name: "Support",
      description: "Customer support work",
      ownerId: "user-1",
      createdAt: createDate(0),
      updatedAt: createDate(1),
    },
    {
      id: "project-2",
      name: "Private",
      description: null,
      ownerId: "user-2",
      createdAt: createDate(0),
      updatedAt: createDate(2),
    },
  ];
  const tickets = [
    {
      id: "ticket-1",
      projectId: "project-1",
      status: "TODO",
      updatedAt: createDate(4),
    },
    {
      id: "ticket-2",
      projectId: "project-1",
      status: "DONE",
      updatedAt: createDate(5),
    },
    {
      id: "ticket-3",
      projectId: "project-2",
      status: "TODO",
      updatedAt: createDate(6),
    },
  ];
  const members = [];

  function projectMatchesAccess(project, where) {
    if (where?.id && project.id !== where.id) {
      return false;
    }

    if (!where?.OR) {
      return project.ownerId === where.ownerId;
    }

    return where.OR.some((condition) => {
      if (condition.ownerId) {
        return project.ownerId === condition.ownerId;
      }

      const userId = condition.members?.some?.userId;

      return members.some(
        (member) => member.projectId === project.id && member.userId === userId
      );
    });
  }

  function attachCount(project) {
    const projectTickets = tickets.filter(
      (ticket) => ticket.projectId === project.id
    );

    return {
      ...project,
      tickets: projectTickets,
      _count: {
        tickets: projectTickets.length,
      },
    };
  }

  const prisma = {
    project: {
      async findMany({ where }) {
        return projects
          .filter((project) => projectMatchesAccess(project, where))
          .sort((left, right) => right.updatedAt - left.updatedAt)
          .map(attachCount);
      },
      async findFirst({ where }) {
        const project =
          projects.find((candidate) =>
            projectMatchesAccess(candidate, where)
          ) ?? null;

        return project ? attachCount(project) : null;
      },
      async findUnique({ where }) {
        return (
          projects.find(
            (project) =>
              project.ownerId === where.ownerId_name.ownerId &&
              project.name === where.ownerId_name.name
          ) ?? null
        );
      },
      async create({ data }) {
        const project = {
          id: `project-${projects.length + 1}`,
          name: data.name,
          description: data.description,
          ownerId: data.ownerId,
          createdAt: createDate(3),
          updatedAt: createDate(3),
        };

        projects.push(project);

        return attachCount(project);
      },
      async delete({ where }) {
        const projectIndex = projects.findIndex(
          (project) => project.id === where.id
        );

        if (projectIndex === -1) {
          throw new Error("Project not found.");
        }

        const [project] = projects.splice(projectIndex, 1);

        for (let index = tickets.length - 1; index >= 0; index -= 1) {
          if (tickets[index].projectId === project.id) {
            tickets.splice(index, 1);
          }
        }

        return project;
      },
    },
    user: {
      async findUnique({ where }) {
        return users.find((user) => user.id === where.id) ?? null;
      },
    },
  };

  return {
    prisma,
    projects,
  };
}

async function startServer(prisma) {
  const app = createApp(prisma);
  const httpServer = createServer(app);

  await new Promise((resolve) => {
    httpServer.listen(0, "127.0.0.1", resolve);
  });

  const address = httpServer.address();

  assert(address && typeof address === "object");

  return {
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      await new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });
    },
  };
}

function createAccessToken() {
  return jwt.sign(
    {
      sub: "user-1",
      email: "owner@example.com",
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: "15m" }
  );
}

async function postProject(server, body) {
  return fetch(`${server.url}/projects`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${createAccessToken()}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function createMockResponse() {
  return {
    body: undefined,
    ended: false,
    statusCode: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      this.ended = true;
      return this;
    },
  };
}

function createMockRequest({ body = {}, params = {}, prisma, user } = {}) {
  return {
    app: {
      locals: {
        prisma,
      },
    },
    body,
    params,
    user: user ?? {
      id: "user-1",
      email: "owner@example.com",
      name: "Owner",
    },
  };
}

test("GET /projects returns projects for the current user with ticket counts", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await listProjects(createMockRequest({ prisma }), response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.projects.length, 1);
  assert.equal(response.body.projects[0].id, "project-1");
  assert.equal(response.body.projects[0].ticketCount, 2);
  assert.equal(response.body.projects[0].ownerId, undefined);
});

test("GET /projects returns an empty list when no projects exist", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await listProjects(
    createMockRequest({
      prisma,
      user: {
        id: "user-3",
        email: "empty@example.com",
        name: "Empty",
      },
    }),
    response
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { projects: [] });
});

test("GET /projects/:id returns an accessible project with ticket counts", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await getProject(
    createMockRequest({
      params: { projectId: "project-1" },
      prisma,
    }),
    response
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.project.id, "project-1");
  assert.equal(response.body.project.ticketCount, 2);
  assert.equal(response.body.project.ownerId, undefined);
});

test("GET /projects/:id returns 404 for another user's project", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await getProject(
    createMockRequest({
      params: { projectId: "project-2" },
      prisma,
    }),
    response
  );

  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.body, { error: "Not found." });
});

test("POST /projects creates a project for the current user", async () => {
  const { prisma, projects } = createPrismaStub();
  const response = createMockResponse();

  await createProject(
    createMockRequest({
      prisma,
      body: {
        name: " Product Roadmap ",
        description: " Launch planning ",
      },
    }),
    response
  );

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.project.name, "Product Roadmap");
  assert.equal(response.body.project.description, "Launch planning");
  assert.equal(response.body.project.ticketCount, 0);
  assert.equal(projects.at(-1).ownerId, "user-1");
});

test("DELETE /projects/:id deletes an owned project and its tickets", async () => {
  const { prisma, projects } = createPrismaStub();
  const response = createMockResponse();

  await deleteProject(
    createMockRequest({
      params: { projectId: "project-1" },
      prisma,
    }),
    response
  );

  assert.equal(response.statusCode, 204);
  assert.equal(response.ended, true);
  assert.deepEqual(
    projects.map((project) => project.id),
    ["project-2"]
  );
});

test("DELETE /projects/:id returns 404 for another user's project", async () => {
  const { prisma, projects } = createPrismaStub();
  const response = createMockResponse();

  await deleteProject(
    createMockRequest({
      params: { projectId: "project-2" },
      prisma,
    }),
    response
  );

  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.body, { error: "Not found." });
  assert.equal(projects.length, 2);
});

test("POST /projects validates project payloads", async () => {
  const { prisma } = createPrismaStub();
  const server = await startServer(prisma);

  try {
    const missingNameResponse = await postProject(server, {
      name: " ",
    });
    const missingNameBody = await missingNameResponse.json();
    const invalidDescriptionResponse = await postProject(server, {
      name: "New Project",
      description: 42,
    });
    const invalidDescriptionBody = await invalidDescriptionResponse.json();

    assert.equal(missingNameResponse.status, 400);
    assert.deepEqual(missingNameBody, {
      error: "Invalid request body.",
      fields: {
        name: ["name is required."],
      },
    });
    assert.equal(invalidDescriptionResponse.status, 400);
    assert.deepEqual(invalidDescriptionBody, {
      error: "Invalid request body.",
      fields: {
        description: ["description must be a string."],
      },
    });
  } finally {
    await server.close();
  }
});

test("POST /projects returns 409 for duplicate project names", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await createProject(
    createMockRequest({
      prisma,
      body: {
        name: "Support",
      },
    }),
    response
  );

  assert.equal(response.statusCode, 409);
  assert.equal(response.body.error, "A project with that name already exists.");
});
