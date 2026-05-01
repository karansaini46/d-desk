import assert from "node:assert/strict";
import test from "node:test";

import {
  createTicket,
  createTicketsBulk,
  deleteTicket,
  listTickets,
  updateTicket,
} from "../dist/tickets.js";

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
      title: "Initial triage",
      description: "Review the incoming issue.",
      status: "TODO",
      priority: "MEDIUM",
      projectId: "project-1",
      assigneeId: "user-2",
      createdAt: createDate(1),
      updatedAt: createDate(1),
    },
    {
      id: "ticket-2",
      title: "Private task",
      description: null,
      status: "DONE",
      priority: "LOW",
      projectId: "project-2",
      assigneeId: null,
      createdAt: createDate(2),
      updatedAt: createDate(2),
    },
  ];
  const createManyCalls = [];

  function attachAssignee(ticket) {
    const assignee = users.find((user) => user.id === ticket.assigneeId);

    return {
      ...ticket,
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
          projects.find(
            (project) =>
              project.id === where.id && project.ownerId === where.ownerId
          ) ?? null
        );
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
      async findFirst({ where }) {
        const ticket =
          tickets.find(
            (item) => item.id === where.id && item.projectId === where.projectId
          ) ?? null;

        return ticket ? attachAssignee(ticket) : null;
      },
      async create({ data }) {
        const ticket = {
          id: `ticket-${tickets.length + 1}`,
          title: data.title,
          description: data.description,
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
            title: item.title,
            description: item.description ?? null,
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
  const request = createMockRequest({
    prisma,
    body: {
      priority: "high",
    },
  });
  const response = createMockResponse();

  await createTicket(request, response);

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.error, "title is required.");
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
  assert.equal(response.body.ticket.status, "in-progress");
  assert.equal(response.body.ticket.priority, "high");
  assert.equal(response.body.ticket.assigneeId, "user-2");
  assert.deepEqual(socketServer.events, [
    {
      event: "ticket:created",
      room: "project:project-1",
      payload: {
        projectId: "project-1",
        ticket: response.body.ticket,
      },
    },
  ]);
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
  assert.equal(createManyCalls.length, 1);
  assert.equal(createManyCalls[0].length, 2);
  assert.equal(createManyCalls[0][0].title, "Draft billing notice");
  assert.equal(createManyCalls[0][0].status, "TODO");
  assert.equal(createManyCalls[0][0].priority, "HIGH");
  assert.equal(createManyCalls[0][0].projectId, "project-1");
  assert.equal(createManyCalls[0][0].assigneeId, null);
  assert.equal(
    createManyCalls[0][0].description,
    [
      "Prepare customer-facing copy.",
      "",
      "Acceptance criteria:",
      "- Notice explains the balance",
      "- Review is requested before sending",
    ].join("\n")
  );
  assert.equal(response.body.tickets[0].title, "Draft billing notice");
  assert.equal(response.body.tickets[0].status, "todo");
  assert.equal(response.body.tickets[0].priority, "high");
  assert.equal(response.body.tickets[1].title, "Confirm account owner");
  assert.deepEqual(socketServer.events, [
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
  ]);
});

test("POST /projects/:id/tickets/bulk rejects invalid payloads before writing", async () => {
  const invalidCases = [
    {
      body: {},
      error: "tickets must be an array.",
    },
    {
      body: [],
      error: "tickets must include at least one item.",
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
      error: "title is required.",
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
      error: "description must be a string.",
    },
    {
      body: [
        {
          title: "Draft billing notice",
          description: "Prepare customer-facing copy.",
          priority: "urgent",
          acceptanceCriteria: [],
        },
      ],
      error: "priority must be one of: low, medium, high.",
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
      error: "acceptanceCriteria must be an array of strings.",
    },
  ];

  for (const invalidCase of invalidCases) {
    const { createManyCalls, prisma } = createPrismaStub();
    const response = createMockResponse();

    await createTicketsBulk(
      createMockRequest({
        prisma,
        body: invalidCase.body,
      }),
      response
    );

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.error, invalidCase.error);
    assert.equal(createManyCalls.length, 0);
  }
});

test("POST /projects/:id/tickets rejects invalid status and priority", async () => {
  const { prisma } = createPrismaStub();
  const invalidStatusResponse = createMockResponse();
  const invalidPriorityResponse = createMockResponse();

  await createTicket(
    createMockRequest({
      prisma,
      body: {
        title: "New task",
        status: "blocked",
      },
    }),
    invalidStatusResponse
  );
  await createTicket(
    createMockRequest({
      prisma,
      body: {
        title: "New task",
        priority: "urgent",
      },
    }),
    invalidPriorityResponse
  );

  assert.equal(invalidStatusResponse.statusCode, 400);
  assert.equal(invalidPriorityResponse.statusCode, 400);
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
      status: "done",
      priority: "low",
      assigneeId: null,
    },
  });
  const response = createMockResponse();

  await updateTicket(request, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.ticket.title, "Updated triage");
  assert.equal(response.body.ticket.status, "done");
  assert.equal(response.body.ticket.priority, "low");
  assert.equal(response.body.ticket.assigneeId, null);
  assert.deepEqual(socketServer.events, [
    {
      event: "ticket:updated",
      room: "project:project-1",
      payload: {
        projectId: "project-1",
        ticket: response.body.ticket,
      },
    },
  ]);
});

test("PATCH /projects/:id/tickets/:ticketId rejects invalid enum values", async () => {
  const { prisma } = createPrismaStub();
  const response = createMockResponse();

  await updateTicket(
    createMockRequest({
      prisma,
      params: {
        ticketId: "ticket-1",
      },
      body: {
        priority: "critical",
      },
    }),
    response
  );

  assert.equal(response.statusCode, 400);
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
  assert.deepEqual(socketServer.events, [
    {
      event: "ticket:deleted",
      room: "project:project-1",
      payload: {
        projectId: "project-1",
        ticket: {
          id: "ticket-1",
          title: "Initial triage",
          description: "Review the incoming issue.",
          status: "todo",
          priority: "medium",
          projectId: "project-1",
          assigneeId: "user-2",
          assignee: {
            id: "user-2",
            email: "assignee@example.com",
            name: "Assignee",
          },
          createdAt: createDate(1),
          updatedAt: createDate(1),
        },
      },
    },
  ]);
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
