import assert from "node:assert/strict";
import test from "node:test";

import { createProject, listProjects } from "../dist/projects.js";

function createDate(offset = 0) {
  return new Date(Date.UTC(2026, 3, 29, 12, offset, 0));
}

function createPrismaStub() {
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
    },
    {
      id: "ticket-2",
      projectId: "project-1",
    },
    {
      id: "ticket-3",
      projectId: "project-2",
    },
  ];

  function attachCount(project) {
    return {
      ...project,
      _count: {
        tickets: tickets.filter((ticket) => ticket.projectId === project.id)
          .length,
      },
    };
  }

  const prisma = {
    project: {
      async findMany({ where }) {
        return projects
          .filter((project) => project.ownerId === where.ownerId)
          .sort((left, right) => right.updatedAt - left.updatedAt)
          .map(attachCount);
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
    },
  };

  return {
    prisma,
    projects,
  };
}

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

function createMockRequest({ body = {}, prisma, user } = {}) {
  return {
    app: {
      locals: {
        prisma,
      },
    },
    body,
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

test("POST /projects validates project payloads", async () => {
  const { prisma } = createPrismaStub();
  const missingNameResponse = createMockResponse();
  const invalidDescriptionResponse = createMockResponse();

  await createProject(
    createMockRequest({
      prisma,
      body: {
        name: " ",
      },
    }),
    missingNameResponse
  );
  await createProject(
    createMockRequest({
      prisma,
      body: {
        name: "New Project",
        description: 42,
      },
    }),
    invalidDescriptionResponse
  );

  assert.equal(missingNameResponse.statusCode, 400);
  assert.equal(missingNameResponse.body.error, "name is required.");
  assert.equal(invalidDescriptionResponse.statusCode, 400);
  assert.equal(
    invalidDescriptionResponse.body.error,
    "description must be a string."
  );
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
