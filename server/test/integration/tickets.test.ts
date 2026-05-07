/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import {
  createTestApp,
  createTestProjectMember,
  createTestProject,
  createTestTicket,
  registerUser,
} from "../test-utils.js";

describe("Tickets Integration Tests", () => {
  let app: Express;
  let user: any;
  let project: any;
  let accessToken: string;

  beforeEach(async () => {
    app = await createTestApp();

    // Create authenticated user
    const authResult = await registerUser(app, {
      email: "ticketuser@example.com",
      name: "Ticket User",
      password: "TicketPassword123!",
    });
    accessToken = authResult.accessToken;
    user = authResult.user;

    // Create a project for testing
    project = await createTestProject(user.id, {
      name: "Test Project",
      description: "A project for testing tickets",
    });
  });

  afterEach(async () => {
    // Cleanup is handled by setup.ts
  });

  describe("GET /projects/:id/tickets", () => {
    beforeEach(async () => {
      // Create some test tickets
      await createTestTicket(project.id, {
        title: "First Ticket",
        description: "First ticket description",
        status: "todo",
        priority: "low",
      });
      await createTestTicket(project.id, {
        title: "Second Ticket",
        description: "Second ticket description",
        status: "in-progress",
        priority: "high",
      });
    });

    it("should return tickets for owned project", async () => {
      const response = await request(app)
        .get(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.tickets).toBeDefined();
      expect(response.body.tickets).toHaveLength(2);
      expect(response.body.tickets[0].title).toBe("First Ticket");
      expect(response.body.tickets[0].status).toBe("todo");
      expect(response.body.tickets[0].priority).toBe("low");
      expect(response.body.tickets[1].title).toBe("Second Ticket");
      expect(response.body.tickets[1].status).toBe("in-progress");
      expect(response.body.tickets[1].priority).toBe("high");
    });

    it("should return 401 for unauthenticated request", async () => {
      const response = await request(app)
        .get(`/projects/${project.id}/tickets`)
        .expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });

    it("should return 404 for non-existent project", async () => {
      const response = await request(app)
        .get("/projects/non-existent-id/tickets")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(404);

      expect(response.body.error).toBe("Not found.");
    });

    it("should return 404 for project not owned by user", async () => {
      // Create another user and project
      const otherAuthResult = await registerUser(app, {
        email: "other@example.com",
        name: "Other User",
        password: "OtherPassword123!",
      });
      const otherProject = await createTestProject(otherAuthResult.user.id, {
        name: "Other Project",
      });

      const response = await request(app)
        .get(`/projects/${otherProject.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(404);

      expect(response.body.error).toBe("Not found.");
    });

    it("should return empty array for project with no tickets", async () => {
      const emptyProject = await createTestProject(user.id, {
        name: "Empty Project",
      });

      const response = await request(app)
        .get(`/projects/${emptyProject.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.tickets).toEqual([]);
    });
  });

  describe("POST /projects/:id/tickets", () => {
    it("should create a ticket successfully", async () => {
      const ticketData = {
        title: "New Test Ticket",
        description: "A new test ticket description",
        acceptanceCriteria: ["Criterion one", "Criterion two"],
        status: "todo",
        priority: "medium",
      };

      const response = await request(app)
        .post(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send(ticketData)
        .expect(201);

      expect(response.body.ticket).toBeDefined();
      expect(response.body.ticket.title).toBe(ticketData.title);
      expect(response.body.ticket.description).toBe(ticketData.description);
      expect(response.body.ticket.acceptanceCriteria).toEqual(
        ticketData.acceptanceCriteria
      );
      expect(response.body.ticket.status).toBe(ticketData.status);
      expect(response.body.ticket.priority).toBe(ticketData.priority);
      expect(response.body.ticket.projectId).toBe(project.id);
      expect(response.body.ticket.assigneeId).toBeNull();
      expect(response.body.ticket.createdAt).toBeDefined();
      expect(response.body.ticket.updatedAt).toBeDefined();
    });

    it("should create a ticket with assignee", async () => {
      // Create another user to be assignee
      const assigneeResult = await registerUser(app, {
        email: "assignee@example.com",
        name: "Assignee User",
        password: "AssigneePassword123!",
      });
      await createTestProjectMember(project.id, assigneeResult.user.id);

      const ticketData = {
        title: "Assigned Ticket",
        description: "Ticket with assignee",
        status: "in-progress",
        priority: "high",
        assigneeId: assigneeResult.user.id,
      };

      const response = await request(app)
        .post(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send(ticketData)
        .expect(201);

      expect(response.body.ticket.assigneeId).toBe(assigneeResult.user.id);
      expect(response.body.ticket.assignee).toBeDefined();
      expect(response.body.ticket.assignee.id).toBe(assigneeResult.user.id);
      expect(response.body.ticket.assignee.name).toBe("Assignee User");
    });

    it("should use default values when not provided", async () => {
      const ticketData = {
        title: "Minimal Ticket",
      };

      const response = await request(app)
        .post(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send(ticketData)
        .expect(201);

      expect(response.body.ticket.title).toBe(ticketData.title);
      expect(response.body.ticket.description).toBeNull();
      expect(response.body.ticket.acceptanceCriteria).toEqual([]);
      expect(response.body.ticket.status).toBe("todo");
      expect(response.body.ticket.priority).toBe("medium");
    });

    it("should return 400 for invalid ticket data", async () => {
      const invalidCases = [
        {
          body: { description: "Missing title" },
          expectedError: "Invalid request body.",
          hasFields: true,
        },
        {
          body: { title: "", description: "Empty title" },
          expectedError: "Invalid request body.",
          hasFields: true,
        },
        {
          body: { title: "Valid Title", status: "invalid" },
          expectedError: "Invalid request body.",
          hasFields: true,
        },
        {
          body: { title: "Valid Title", priority: "invalid" },
          expectedError: "Invalid request body.",
          hasFields: true,
        },
        {
          body: { title: "Valid Title", assigneeId: "invalid-id" },
          expectedError: "assigneeId must reference a project member.",
          hasFields: false,
        },
      ];

      for (const testCase of invalidCases) {
        const response = await request(app)
          .post(`/projects/${project.id}/tickets`)
          .set("Authorization", `Bearer ${accessToken}`)
          .send(testCase.body)
          .expect(400);

        expect(response.body.error).toBe(testCase.expectedError);
        if (testCase.hasFields) {
          expect(response.body.fields).toBeDefined();
        }
      }
    });

    it("should return 401 for unauthenticated request", async () => {
      const response = await request(app)
        .post(`/projects/${project.id}/tickets`)
        .send({ title: "Test Ticket" })
        .expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });

    it("should return 404 for non-existent project", async () => {
      const response = await request(app)
        .post("/projects/non-existent-id/tickets")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ title: "Test Ticket" })
        .expect(404);

      expect(response.body.error).toBe("Not found.");
    });
  });

  describe("POST /projects/:id/tickets/bulk", () => {
    it("should create multiple tickets successfully", async () => {
      const ticketsData = [
        {
          title: "Bulk Ticket 1",
          description: "First bulk ticket",
          priority: "high",
          acceptanceCriteria: ["Criteria 1", "Criteria 2"],
        },
        {
          title: "Bulk Ticket 2",
          description: "Second bulk ticket",
          priority: "low",
          acceptanceCriteria: ["Criteria 3"],
        },
      ];

      const response = await request(app)
        .post(`/projects/${project.id}/tickets/bulk`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send(ticketsData)
        .expect(201);

      expect(response.body.tickets).toBeDefined();
      expect(response.body.tickets).toHaveLength(2);
      expect(response.body.tickets[0].title).toBe("Bulk Ticket 1");
      expect(response.body.tickets[0].status).toBe("todo");
      expect(response.body.tickets[0].priority).toBe("high");
      expect(response.body.tickets[0].description).toContain(
        "First bulk ticket"
      );
      expect(response.body.tickets[0].acceptanceCriteria).toEqual([
        "Criteria 1",
        "Criteria 2",
      ]);
      expect(response.body.tickets[1].title).toBe("Bulk Ticket 2");
      expect(response.body.tickets[1].priority).toBe("low");
      expect(response.body.tickets[1].acceptanceCriteria).toEqual([
        "Criteria 3",
      ]);
    });

    it("should return 400 for invalid bulk data", async () => {
      const invalidCases = [
        { body: [], expectedError: "tickets must include at least one item." },
        { body: {}, expectedError: "tickets must be an array." },
        {
          body: [
            {
              title: "",
              description: "Test",
              priority: "high",
              acceptanceCriteria: [],
            },
          ],
          expectedError: "title is required.",
        },
      ];

      for (const testCase of invalidCases) {
        const response = await request(app)
          .post(`/projects/${project.id}/tickets/bulk`)
          .set("Authorization", `Bearer ${accessToken}`)
          .send(testCase.body)
          .expect(400);

        expect(response.body.error).toBe("Invalid request body.");
      }
    });
  });

  describe("PATCH /projects/:id/tickets/:ticketId", () => {
    let ticket: any;

    beforeEach(async () => {
      ticket = await createTestTicket(project.id, {
        title: "Original Ticket",
        description: "Original description",
        status: "todo",
        priority: "medium",
      });
    });

    it("should update ticket successfully", async () => {
      const updateData = {
        title: "Updated Ticket",
        description: "Updated description",
        acceptanceCriteria: ["Updated criterion"],
        status: "done",
        priority: "low",
      };

      const response = await request(app)
        .patch(`/projects/${project.id}/tickets/${ticket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.ticket.title).toBe(updateData.title);
      expect(response.body.ticket.description).toBe(updateData.description);
      expect(response.body.ticket.acceptanceCriteria).toEqual(
        updateData.acceptanceCriteria
      );
      expect(response.body.ticket.status).toBe(updateData.status);
      expect(response.body.ticket.priority).toBe(updateData.priority);
    });

    it("should update ticket partially", async () => {
      const updateData = {
        status: "in-progress",
      };

      const response = await request(app)
        .patch(`/projects/${project.id}/tickets/${ticket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.ticket.title).toBe("Original Ticket");
      expect(response.body.ticket.status).toBe(updateData.status);
      expect(response.body.ticket.priority).toBe("medium");
    });

    it("should update assignee", async () => {
      const assigneeResult = await registerUser(app, {
        email: "newassignee@example.com",
        name: "New Assignee",
        password: "NewAssigneePassword123!",
      });
      await createTestProjectMember(project.id, assigneeResult.user.id);

      const updateData = {
        assigneeId: assigneeResult.user.id,
      };

      const response = await request(app)
        .patch(`/projects/${project.id}/tickets/${ticket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.ticket.assigneeId).toBe(assigneeResult.user.id);
      expect(response.body.ticket.assignee.id).toBe(assigneeResult.user.id);
    });

    it("should remove assignee", async () => {
      // First assign someone
      const assigneeResult = await registerUser(app, {
        email: "tempassignee@example.com",
        name: "Temp Assignee",
        password: "TempAssigneePassword123!",
      });
      await createTestProjectMember(project.id, assigneeResult.user.id);

      await request(app)
        .patch(`/projects/${project.id}/tickets/${ticket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ assigneeId: assigneeResult.user.id });

      // Then remove assignee
      const response = await request(app)
        .patch(`/projects/${project.id}/tickets/${ticket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ assigneeId: null })
        .expect(200);

      expect(response.body.ticket.assigneeId).toBeNull();
      expect(response.body.ticket.assignee).toBeNull();
    });

    it("should return 400 for invalid update data", async () => {
      const response = await request(app)
        .patch(`/projects/${project.id}/tickets/${ticket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ status: "invalid" })
        .expect(400);

      expect(response.body.error).toBe("Invalid request body.");
    });

    it("should return 404 for non-existent ticket", async () => {
      const response = await request(app)
        .patch(`/projects/${project.id}/tickets/non-existent-ticket`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ title: "Updated" })
        .expect(404);

      expect(response.body.error).toBe("Not found.");
    });

    it("should return 401 for unauthenticated request", async () => {
      const response = await request(app)
        .patch(`/projects/${project.id}/tickets/${ticket.id}`)
        .send({ title: "Updated" })
        .expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });
  });

  describe("DELETE /projects/:id/tickets/:ticketId", () => {
    let ticket: any;

    beforeEach(async () => {
      ticket = await createTestTicket(project.id, {
        title: "Ticket to Delete",
        description: "This ticket will be deleted",
      });
    });

    it("should delete ticket successfully", async () => {
      const response = await request(app)
        .delete(`/projects/${project.id}/tickets/${ticket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(204);

      expect(response.body).toEqual({});

      // Verify ticket is deleted
      const getResponse = await request(app)
        .get(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(getResponse.body.tickets).toHaveLength(0);
    });

    it("should return 404 for non-existent ticket", async () => {
      const response = await request(app)
        .delete(`/projects/${project.id}/tickets/non-existent-ticket`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(404);

      expect(response.body.error).toBe("Not found.");
    });

    it("should return 401 for unauthenticated request", async () => {
      const response = await request(app)
        .delete(`/projects/${project.id}/tickets/${ticket.id}`)
        .expect(401);

      expect(response.body.error).toBe("Unauthorized.");
    });
  });

  describe("Full CRUD Cycle", () => {
    it("should complete full CRUD operations", async () => {
      // CREATE
      const createResponse = await request(app)
        .post(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          title: "CRUD Test Ticket",
          description: "Testing full CRUD cycle",
          status: "todo",
          priority: "medium",
        })
        .expect(201);

      const createdTicket = createResponse.body.ticket;
      expect(createdTicket.title).toBe("CRUD Test Ticket");

      // READ
      const readResponse = await request(app)
        .get(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(readResponse.body.tickets).toHaveLength(1);
      expect(readResponse.body.tickets[0].id).toBe(createdTicket.id);

      // UPDATE
      const updateResponse = await request(app)
        .patch(`/projects/${project.id}/tickets/${createdTicket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          title: "Updated CRUD Ticket",
          status: "done",
          priority: "high",
        })
        .expect(200);

      expect(updateResponse.body.ticket.title).toBe("Updated CRUD Ticket");
      expect(updateResponse.body.ticket.status).toBe("done");

      // DELETE
      await request(app)
        .delete(`/projects/${project.id}/tickets/${createdTicket.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(204);

      // Verify deletion
      const finalReadResponse = await request(app)
        .get(`/projects/${project.id}/tickets`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(finalReadResponse.body.tickets).toHaveLength(0);
    });
  });
});
