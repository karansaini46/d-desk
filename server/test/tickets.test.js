import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import jwt from "jsonwebtoken";

import { createApp } from "../dist/app.js";
import {
  createTicket,
  createTicketsBulk,
  deleteTicket,
  listTickets,
  updateTicket,
} from "../dist/tickets.js";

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
      createdAt: createDate(),
      updatedAt: createDate(),
    },
    {
      id: "user-2",
      email: "assignee@example.com",
      name: "Assignee",
      createdAt: createDate(),
      updatedAt: createDate(),
    },
  ];
  const projects = [
    {
      id: "project-1",
      name: "Support",
      ownerId: "user-1",
      createdAt: createDate(),
      updatedAt: createDate(),
    },
    {
      id: "project-2",
      name: "Other",
      ownerId: "user-2",
      createdAt: createDate(),
      updatedAt: createDate(),
    },
  ];
  const tickets = [
    {
      id: "ticket-1",
      ticketNumber: 1,
      title: "Initial triage",
      description: "Review the incoming issue.",
      acceptanceCriteria: ["Customer impact is understood"],
      completedAcceptanceCriteria: [],
      labels: [],
      dueDate: null,
      status: "TODO",
      priority: "MEDIUM",
      projectId: "project-1",
      assigneeId: "user-2",
      createdAt: createDate(1),
      updatedAt: createDate(1),
    },
    {
      id: "ticket-2",
      ticketNumber: 1,
      title: "Private task",
      description: null,
      acceptanceCriteria: [],
      completedAcceptanceCriteria: [],
      labels: [],
      dueDate: null,
      status: "DONE",
      priority: "LOW",
      projectId: "project-2",
      assigneeId: null,
      createdAt: createDate(2),
      updatedAt: createDate(2),
    },
  ];
  const members = [
    {
      id: "member-1",
      projectId: "project-1",
      userId: "user-2",
      createdAt: createDate(),
      updatedAt: createDate(),
    },
  ];
  const activities = [];
  const notifications = [];
  const createManyCalls = [];

  function projectMatchesAccess(project, where) {
    if (where.id && project.id !== where.id) {
      return false;
    }

    if (!where.OR) {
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

  function attachAssignee(ticket) {
    const assignee = users.find((user) => user.id === ticket.assigneeId);

    return {
      ...ticket,
      activities: activities.filter(
        (activity) => activity.ticketId === ticket.id
      ),
      assignee: assignee
        ? {
            id: assignee.id,
            email: assignee.email,
            name: assignee.name,
          }
        : null,
    };
  }

  const prisma = {
    project: {
      async findFirst({ where }) {
        return (
          projects.find((project) => projectMatchesAccess(project, where)) ??
          null
        );
      },
      async update({ where, data }) {
        const project = projects.find((item) => item.id === where.id);
        Object.assign(project, data, { updatedAt: createDate(5) });

        return project;
      },
    },
    ticket: {
      async findMany({ where }) {
        return tickets
          .filter((ticket) => {
            if (where.projectId && ticket.projectId !== where.projectId) {
              return false;
            }

            if (where.id?.in && !where.id.in.includes(ticket.id)) {
              return false;
            }

            return true;
          })
          .sort((left, right) => left.createdAt - right.createdAt)
          .map(attachAssignee);
      },
      async aggregate({ where }) {
        const projectTickets = tickets.filter(
          (ticket) => ticket.projectId === where.projectId
        );

        return {
          _max: {
            ticketNumber: Math.max(
              0,
              ...projectTickets.map((ticket) => ticket.ticketNumber ?? 0)
            ),
          },
        };
      },
      async findFirst({ where }) {
        const ticket =
          tickets.find(
            (item) => item.id === where.id && item.projectId === where.projectId
          ) ?? null;

        return ticket ? attachAssignee(ticket) : null;
      },
      async findUniqueOrThrow({ where }) {
        const ticket = tickets.find((item) => item.id === where.id);

        if (!ticket) {
          throw new Error("not found");
        }

        return attachAssignee(ticket);
      },
      async create({ data }) {
        const ticket = {
          id: data.id ?? `ticket-${tickets.length + 1}`,
          ticketNumber: data.ticketNumber,
          title: data.title,
          description: data.description,
          acceptanceCriteria: data.acceptanceCriteria ?? [],
          completedAcceptanceCriteria: data.completedAcceptanceCriteria ?? [],
          labels: data.labels ?? [],
          dueDate: data.dueDate ?? null,
          status: data.status,
          priority: data.priority,
          projectId: data.projectId,
          assigneeId: data.assigneeId,
          createdAt: createDate(3),
          updatedAt: createDate(3),
        };

        tickets.push(ticket);

        return attachAssignee(ticket);
      },
      async createMany({ data }) {
        const nextTickets = Array.isArray(data) ? data : [data];

        createManyCalls.push(nextTickets);

        nextTickets.forEach((item, index) => {
          tickets.push({
            id: item.id,
            ticketNumber: item.ticketNumber,
            title: item.title,
            description: item.description ?? null,
            acceptanceCriteria: item.acceptanceCriteria ?? [],
            completedAcceptanceCriteria: item.completedAcceptanceCriteria ?? [],
            labels: item.labels ?? [],
            dueDate: item.dueDate ?? null,
            status: item.status ?? "TODO",
            priority: item.priority ?? "MEDIUM",
            projectId: item.projectId,
            assigneeId: item.assigneeId ?? null,
            createdAt: createDate(10 + index),
            updatedAt: createDate(10 + index),
          });
        });

        return { count: nextTickets.length };
      },
      async update({ where, data }) {
        const ticket = tickets.find((item) => item.id === where.id);
        Object.assign(ticket, data, { updatedAt: createDate(4) });

        return attachAssignee(ticket);
      },
      async delete({ where }) {
        const index = tickets.findIndex((ticket) => ticket.id === where.id);
        const [deletedTicket] = tickets.splice(index, 1);

        return deletedTicket;
      },
    },
    user: {
      async findUnique({ where }) {
        return users.find((user) => user.id === where.id) ?? null;
      },
    },
    projectMember: {
      async findUnique({ where }) {
        return (
          members.find(
            (member) =>
              member.projectId === where.projectId_userId.projectId &&
              member.userId === where.projectId_userId.userId
          ) ?? null
        );
      },
    },
    ticketActivity: {
      async create({ data }) {
        const activity = {
          id: `activity-${activities.length + 1}`,
          ticketId: data.ticketId,
          message: data.message,
          createdAt: createDate(20 + activities.length),
        };

        activities.push(activity);

        return activity;
      },
      async createMany({ data }) {
        data.forEach((item) => {
          activities.push({
            id: `activity-${activities.length + 1}`,
            ticketId: item.ticketId,
            message: item.message,
            createdAt: createDate(20 + activities.length),
          });
        });

        return { count: data.length };
      },
    },
    notification: {
      async create({ data }) {
        const notification = {
          id: `notification-${notifications.length + 1}`,
          userId: data.userId,
          projectId: data.projectId,
          ticketId: data.ticketId,
          action: data.action,
          projectName: data.projectName,
          readAt: null,
          createdAt: createDate(30 + notifications.length),
        };

        notifications.push(notification);

        return notification;
      },
    },
    async $transaction(callback) {
      return callback(prisma);
    },
  };

  return {
    createManyCalls,
    prisma,
    tickets,
  };
}

function createMockResponse() {
  return {
    body: undefined,
    statusCode: undefined,
    sent: false,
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
      this.sent = true;
      return this;
    },
  };
}

function createMockSocketServer() {
  const events = [];

  return {
    events,
    to(room) {
      return {
        emit(event, payload) {
          events.push({ event, payload, room });
        },
      };
    },
  };
}

function createMockRequest({
  body = {},
  params = {},
  prisma,
  socketServer,
  user,
} = {}) {
  return {
    app: {
      locals: {
        prisma,
        socketServer,
      },
    },
    body,
    params: {
      id: "project-1",
      ...params,
    },
    user: user ?? {
      id: "user-1",
      email: "owner@example.com",
      name: "Owner",
    },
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

async function requestJson(server, path, method, body) {
  return fetch(`${server.url}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${createAccessToken()}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("GET /projects/:id/tickets returns tickets for an owned project", async () => {
  const { prisma } = createPrismaStub();
  const request = createMockRequest({ prisma });
  const response = createMockResponse();

  await listTickets(request, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.tickets.length, 1);
  assert.equal(response.body.tickets[0].id, "ticket-1");
  assert.equal(response.body.tickets[0].status, "todo");
  assert.equal(response.body.tickets[0].priority, "medium");
  assert.equal(response.body.tickets[0].assignee.id, "user-2");
});

test("POST /projects/:id/tickets with missing title returns 400", async () => {
  const { prisma } = createPrismaStub();
  const server = await startServer(prisma);

  try {
    const response = await requestJson(
      server,
      "/projects/project-1/tickets",
      "POST",
      {
        priority: "high",
      }
    );
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.deepEqual(body, {
      error: "Invalid request body.",
      fields: {
        title: ["title is required."],
      },
    });
  } finally {
    await server.close();
  }
});

test("POST /projects/:id/tickets creates a ticket with status, priority, and assignee", async () => {
  const { prisma } = createPrismaStub();
  const socketServer = createMockSocketServer();
  const request = createMockRequest({
    prisma,
    socketServer,
    body: {
      title: " Escalate account issue ",
      description: " Customer needs follow-up. ",
      acceptanceCriteria: [
        "Owner has a clear next step",
        "Support note is visible internally",
      ],
      status: "in-progress",
      priority: "high",
      assigneeId: "user-2",
    },
  });
  const response = createMockResponse();

  await createTicket(request, response);

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.ticket.title, "Escalate account issue");
  assert.equal(response.body.ticket.description, "Customer needs follow-up.");
  assert.deepEqual(response.body.ticket.acceptanceCriteria, [
    "Owner has a clear next step",
    "Support note is visible internally",
  ]);
  assert.equal(response.body.ticket.status, "in-progress");
  assert.equal(response.body.ticket.priority, "high");
  assert.equal(response.body.ticket.assigneeId, "user-2");
  assert.deepEqual(
    socketServer.events.filter((item) => item.event === "ticket:created"),
    [
      {
        event: "ticket:created",
        room: "project:project-1",
        payload: {
          projectId: "project-1",
          ticket: response.body.ticket,
        },
      },
    ]
  );
});

test("POST /projects/:id/tickets/bulk creates tickets in one batch and emits events", async () => {
  const { createManyCalls, prisma } = createPrismaStub();
  const socketServer = createMockSocketServer();
  const request = createMockRequest({
    prisma,
    socketServer,
    body: [
      {
        title: " Draft billing notice ",
        description: "Prepare customer-facing copy.",
        priority: "high",
        acceptanceCriteria: [
          "Notice explains the balance",
          "Review is requested before sending",
        ],
      },
      {
        title: "Confirm account owner",
        description: "Check the account contact details.",
        priority: "low",
        acceptanceCriteria: ["Owner email is verified"],
      },
    ],
  });
  const response = createMockResponse();

  await createTicketsBulk(request, response);

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.tickets.length, 2);
  assert.equal(createManyCalls.length, 0);
  assert.equal(response.body.tickets[0].title, "Draft billing notice");
  assert.equal(response.body.tickets[0].status, "todo");
  assert.equal(response.body.tickets[0].priority, "high");
  assert.deepEqual(response.body.tickets[0].acceptanceCriteria, [
    "Notice explains the balance",
    "Review is requested before sending",
  ]);
  assert.equal(response.body.tickets[1].title, "Confirm account owner");
  assert.deepEqual(
    socketServer.events.filter((item) => item.event === "ticket:created"),
    [
      {
        event: "ticket:created",
        room: "project:project-1",
        payload: {
          projectId: "project-1",
          ticket: response.body.tickets[0],
        },
      },
      {
        event: "ticket:created",
        room: "project:project-1",
        payload: {
          projectId: "project-1",
          ticket: response.body.tickets[1],
        },
      },
    ]
  );
});

test("POST /projects/:id/tickets/bulk rejects invalid payloads before writing", async () => {
  const invalidCases = [
    {
      body: {},
      field: "body",
      message: "tickets must be an array.",
    },
    {
      body: [],
      field: "body",
      message: "tickets must include at least one item.",
    },
    {
      body: [
        {
          title: "",
          description: "Prepare customer-facing copy.",
          priority: "high",
          acceptanceCriteria: [],
        },
      ],
      field: "0.title",
      message: "title is required.",
    },
    {
      body: [
        {
          title: "Draft billing notice",
          description: null,
          priority: "high",
          acceptanceCriteria: [],
        },
      ],
      field: "0.description",
      message: "description must be a string.",
    },
    {
      body: [
        {
          title: "Draft billing notice",
          description: "Prepare customer-facing copy.",
          priority: "critical",
          acceptanceCriteria: [],
        },
      ],
      field: "0.priority",
      message: "priority must be one of: low, medium, high, urgent.",
    },
    {
      body: [
        {
          title: "Draft billing notice",
          description: "Prepare customer-facing copy.",
          priority: "high",
          acceptanceCriteria: [123],
        },
      ],
      field: "0.acceptanceCriteria.0",
      message: "acceptanceCriteria must be an array of strings.",
    },
  ];

  for (const invalidCase of invalidCases) {
    const { createManyCalls, prisma } = createPrismaStub();
    const server = await startServer(prisma);

    try {
      const response = await requestJson(
        server,
        "/projects/project-1/tickets/bulk",
        "POST",
        invalidCase.body
      );
      const body = await response.json();

      assert.equal(response.status, 400);
      assert.equal(body.error, "Invalid request body.");
      assert.deepEqual(body.fields[invalidCase.field], [invalidCase.message]);
      assert.equal(createManyCalls.length, 0);
    } finally {
      await server.close();
    }
  }
});

test("POST /projects/:id/tickets rejects invalid status and priority", async () => {
  const { prisma } = createPrismaStub();
  const server = await startServer(prisma);

  try {
    const invalidStatusResponse = await requestJson(
      server,
      "/projects/project-1/tickets",
      "POST",
      {
        title: "New task",
        status: "blocked",
      }
    );
    const invalidPriorityResponse = await requestJson(
      server,
      "/projects/project-1/tickets",
      "POST",
      {
        title: "New task",
        priority: "critical",
      }
    );
    const invalidStatusBody = await invalidStatusResponse.json();
    const invalidPriorityBody = await invalidPriorityResponse.json();

    assert.equal(invalidStatusResponse.status, 400);
    assert.deepEqual(invalidStatusBody, {
      error: "Invalid request body.",
      fields: {
        status: ["status must be one of: todo, in-progress, done, cancelled."],
      },
    });
    assert.equal(invalidPriorityResponse.status, 400);
    assert.deepEqual(invalidPriorityBody, {
      error: "Invalid request body.",
      fields: {
        priority: ["priority must be one of: low, medium, high, urgent."],
      },
    });
  } finally {
    await server.close();
  }
});

test("PATCH /projects/:id/tickets/:ticketId updates allowed fields", async () => {
  const { prisma } = createPrismaStub();
  const socketServer = createMockSocketServer();
  const request = createMockRequest({
    prisma,
    socketServer,
    params: {
      ticketId: "ticket-1",
    },
    body: {
      title: "Updated triage",
      acceptanceCriteria: ["Issue is reproduced", "Resolution is documented"],
      status: "done",
      priority: "low",
      assigneeId: null,
    },
  });
  const response = createMockResponse();

  await updateTicket(request, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.ticket.title, "Updated triage");
  assert.deepEqual(response.body.ticket.acceptanceCriteria, [
    "Issue is reproduced",
    "Resolution is documented",
  ]);
  assert.equal(response.body.ticket.status, "done");
  assert.equal(response.body.ticket.priority, "low");
  assert.equal(response.body.ticket.assigneeId, null);
  assert.deepEqual(
    socketServer.events.filter((item) => item.event === "ticket:updated"),
    [
      {
        event: "ticket:updated",
        room: "project:project-1",
        payload: {
          projectId: "project-1",
          ticket: response.body.ticket,
        },
      },
    ]
  );
});

test("PATCH /projects/:id/tickets/:ticketId rejects invalid enum values", async () => {
  const { prisma } = createPrismaStub();
  const server = await startServer(prisma);

  try {
    const response = await requestJson(
      server,
      "/projects/project-1/tickets/ticket-1",
      "PATCH",
      {
        priority: "critical",
      }
    );
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.deepEqual(body, {
      error: "Invalid request body.",
      fields: {
        priority: ["priority must be one of: low, medium, high, urgent."],
      },
    });
  } finally {
    await server.close();
  }
});

test("DELETE /projects/:id/tickets/:ticketId deletes a nested ticket", async () => {
  const { prisma, tickets } = createPrismaStub();
  const socketServer = createMockSocketServer();
  const request = createMockRequest({
    prisma,
    socketServer,
    params: {
      ticketId: "ticket-1",
    },
  });
  const response = createMockResponse();

  await deleteTicket(request, response);

  assert.equal(response.statusCode, 204);
  assert.equal(response.sent, true);
  assert.equal(
    tickets.some((ticket) => ticket.id === "ticket-1"),
    false
  );
  assert.deepEqual(
    socketServer.events.filter((item) => item.event === "ticket:deleted"),
    [
      {
        event: "ticket:deleted",
        room: "project:project-1",
        payload: {
          projectId: "project-1",
          ticketId: "ticket-1",
        },
      },
    ]
  );
});

test("ticket handlers return 404 for projects outside the current user", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await listTickets(
    createMockRequest({
      prisma,
      params: {
        id: "project-2",
      },
    }),
    response
  );

  assert.equal(response.statusCode, 404);
});
