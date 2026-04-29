import assert from "node:assert/strict";
import test from "node:test";

import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject,
} from "../dist/projects.js";

function createProjectRecord(projects, data) {
  const now = new Date();

  return {
    id: `project-${projects.length + 1}`,
    name: data.name,
    description: data.description ?? null,
    ownerId: data.ownerId,
    createdAt: now,
    updatedAt: now,
  };
}

function createPrismaStub() {
  const projects = [];
  const tickets = [];
  const prisma = {
    project: {
      async findMany({ where, orderBy }) {
        const matchingProjects = projects.filter(
          (project) => project.ownerId === where.ownerId
        );

        if (orderBy?.createdAt === "asc") {
          return matchingProjects.sort((left, right) => {
            return left.createdAt.getTime() - right.createdAt.getTime();
          });
        }

        return matchingProjects;
      },
      async create({ data }) {
        if (
          projects.some(
            (project) =>
              project.ownerId === data.ownerId && project.name === data.name
          )
        ) {
          throw { code: "P2002" };
        }

        const project = createProjectRecord(projects, data);
        projects.push(project);

        return project;
      },
      async findFirst({ where }) {
        return (
          projects.find(
            (project) =>
              project.id === where.id && project.ownerId === where.ownerId
          ) ?? null
        );
      },
      async findUnique({ where }) {
        return projects.find((project) => project.id === where.id) ?? null;
      },
      async updateMany({ where, data }) {
        const project = projects.find(
          (candidate) =>
            candidate.id === where.id && candidate.ownerId === where.ownerId
        );

        if (!project) {
          return { count: 0 };
        }

        if (
          data.name &&
          projects.some(
            (candidate) =>
              candidate.id !== project.id &&
              candidate.ownerId === project.ownerId &&
              candidate.name === data.name
          )
        ) {
          throw { code: "P2002" };
        }

        Object.assign(project, data, { updatedAt: new Date() });

        return { count: 1 };
      },
      async deleteMany({ where }) {
        const projectIndex = projects.findIndex(
          (project) =>
            project.id === where.id && project.ownerId === where.ownerId
        );

        if (projectIndex === -1) {
          return { count: 0 };
        }

        const [project] = projects.splice(projectIndex, 1);

        for (let index = tickets.length - 1; index >= 0; index -= 1) {
          if (tickets[index].projectId === project.id) {
            tickets.splice(index, 1);
          }
        }

        return { count: 1 };
      },
    },
    async $transaction(callback) {
      return callback(prisma);
    },
  };

  return {
    prisma,
    projects,
    tickets,
  };
}

function createMockResponse() {
  return {
    body: undefined,
    statusCode: undefined,
    ended: false,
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

function createMockRequest({ body = {}, params = {}, prisma, user }) {
  return {
    app: {
      locals: {
        prisma,
      },
    },
    body,
    params,
    user,
  };
}

test("GET /projects returns only the authenticated user's projects", async () => {
  const { prisma, projects } = createPrismaStub();
  const user = { id: "user-1", email: "one@example.com", name: "One" };
  projects.push(
    createProjectRecord(projects, {
      name: "Owned",
      description: "Visible",
      ownerId: user.id,
    }),
    createProjectRecord(projects, {
      name: "Other",
      description: "Hidden",
      ownerId: "user-2",
    })
  );
  const response = createMockResponse();

  await listProjects(createMockRequest({ prisma, user }), response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.projects.length, 1);
  assert.equal(response.body.projects[0].name, "Owned");
});

test("POST /projects validates name and creates an owned project", async () => {
  const { prisma, projects } = createPrismaStub();
  const user = { id: "user-1", email: "one@example.com", name: "One" };
  const invalidResponse = createMockResponse();

  await createProject(
    createMockRequest({
      body: { description: "Missing name" },
      prisma,
      user,
    }),
    invalidResponse
  );

  assert.equal(invalidResponse.statusCode, 400);
  assert.deepEqual(invalidResponse.body, { error: "name is required." });

  const response = createMockResponse();

  await createProject(
    createMockRequest({
      body: { name: "  Roadmap  ", description: "  Q2 priorities  " },
      prisma,
      user,
    }),
    response
  );

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.project.name, "Roadmap");
  assert.equal(response.body.project.description, "Q2 priorities");
  assert.equal(response.body.project.ownerId, user.id);
  assert.equal(projects.length, 1);
});

test("GET /projects/:id returns 404 for another user's project", async () => {
  const { prisma, projects } = createPrismaStub();
  const user = { id: "user-1", email: "one@example.com", name: "One" };
  const project = createProjectRecord(projects, {
    name: "Other",
    ownerId: "user-2",
  });
  projects.push(project);
  const response = createMockResponse();

  await getProject(
    createMockRequest({
      params: { id: project.id },
      prisma,
      user,
    }),
    response
  );

  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.body, { error: "Project not found." });
});

test("PATCH /projects/:id supports partial updates and validates name", async () => {
  const { prisma, projects } = createPrismaStub();
  const user = { id: "user-1", email: "one@example.com", name: "One" };
  const project = createProjectRecord(projects, {
    name: "Original",
    description: "Initial",
    ownerId: user.id,
  });
  projects.push(project);

  const invalidResponse = createMockResponse();
  await updateProject(
    createMockRequest({
      body: { name: " " },
      params: { id: project.id },
      prisma,
      user,
    }),
    invalidResponse
  );

  assert.equal(invalidResponse.statusCode, 400);
  assert.deepEqual(invalidResponse.body, {
    error: "name must be a non-empty string.",
  });

  const response = createMockResponse();
  await updateProject(
    createMockRequest({
      body: { description: null },
      params: { id: project.id },
      prisma,
      user,
    }),
    response
  );

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.project.name, "Original");
  assert.equal(response.body.project.description, null);
});

test("PATCH /projects/:id returns 404 for another user's project", async () => {
  const { prisma, projects } = createPrismaStub();
  const user = { id: "user-1", email: "one@example.com", name: "One" };
  const project = createProjectRecord(projects, {
    name: "Other",
    ownerId: "user-2",
  });
  projects.push(project);
  const response = createMockResponse();

  await updateProject(
    createMockRequest({
      body: { name: "Updated" },
      params: { id: project.id },
      prisma,
      user,
    }),
    response
  );

  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.body, { error: "Project not found." });
});

test("DELETE /projects/:id deletes an owned project and associated tickets", async () => {
  const { prisma, projects, tickets } = createPrismaStub();
  const user = { id: "user-1", email: "one@example.com", name: "One" };
  const project = createProjectRecord(projects, {
    name: "Deletable",
    ownerId: user.id,
  });
  projects.push(project);
  tickets.push(
    { id: "ticket-1", projectId: project.id },
    { id: "ticket-2", projectId: project.id },
    { id: "ticket-3", projectId: "project-other" }
  );
  const response = createMockResponse();

  await deleteProject(
    createMockRequest({
      params: { id: project.id },
      prisma,
      user,
    }),
    response
  );

  assert.equal(response.statusCode, 204);
  assert.equal(projects.length, 0);
  assert.deepEqual(
    tickets.map((ticket) => ticket.id),
    ["ticket-3"]
  );
});

test("project names must be unique per owner", async () => {
  const { prisma } = createPrismaStub();
  const user = { id: "user-1", email: "one@example.com", name: "One" };

  await createProject(
    createMockRequest({
      body: { name: "Roadmap" },
      prisma,
      user,
    }),
    createMockResponse()
  );

  const response = createMockResponse();

  await createProject(
    createMockRequest({
      body: { name: "Roadmap" },
      prisma,
      user,
    }),
    response
  );

  assert.equal(response.statusCode, 409);
  assert.deepEqual(response.body, {
    error: "A project with that name already exists.",
  });
});
