import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AIBreakdownModal } from "@/components/AIBreakdownModal";
import {
  breakdownTaskRequest,
  createTicketsBulkRequest,
  type Ticket,
} from "@/lib/api";

const mockBreakdownTaskRequest = vi.mocked(breakdownTaskRequest);
const mockCreateTicketsBulkRequest = vi.mocked(createTicketsBulkRequest);

describe("AIBreakdownModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates tickets from previewed AI tasks and reports success", async () => {
    const user = userEvent.setup();
    const createdTickets: Ticket[] = [
      {
        id: "ticket-1",
        ticketNumber: 1,
        ticketKey: "DD-01",
        title: "Task one",
        description: "First task",
        acceptanceCriteria: [
          "Criterion one",
          "Criterion two",
          "Criterion three",
        ],
        completedAcceptanceCriteria: [],
        labels: [],
        dueDate: null,
        status: "todo",
        priority: "medium",
        projectId: "project-1",
        assigneeId: null,
        assignee: null,
        activities: [],
        createdAt: "2026-05-06T10:00:00.000Z",
        updatedAt: "2026-05-06T10:00:00.000Z",
      },
      {
        id: "ticket-2",
        ticketNumber: 2,
        ticketKey: "DD-02",
        title: "Task two",
        description: "Second task",
        acceptanceCriteria: [
          "Criterion one",
          "Criterion two",
          "Criterion three",
        ],
        completedAcceptanceCriteria: [],
        labels: [],
        dueDate: null,
        status: "todo",
        priority: "high",
        projectId: "project-1",
        assigneeId: null,
        assignee: null,
        activities: [],
        createdAt: "2026-05-06T10:00:00.000Z",
        updatedAt: "2026-05-06T10:00:00.000Z",
      },
    ];

    mockBreakdownTaskRequest.mockResolvedValue([
      {
        title: "Task one",
        description: "First task",
        priority: "medium",
        acceptanceCriteria: [
          "Criterion one",
          "Criterion two",
          "Criterion three",
        ],
      },
      {
        title: "Task two",
        description: "Second task",
        priority: "high",
        acceptanceCriteria: [
          "Criterion one",
          "Criterion two",
          "Criterion three",
        ],
      },
    ]);
    mockCreateTicketsBulkRequest.mockResolvedValue(createdTickets);

    const onTicketsCreated = vi.fn();

    render(
      <AIBreakdownModal
        onTicketsCreated={onTicketsCreated}
        projectId="project-1"
      />
    );

    await user.click(screen.getByRole("button", { name: /ai breakdown/i }));
    await user.type(
      screen.getByRole("textbox", { name: /task description/i }),
      "Build an astrology app from scratch"
    );
    await user.click(
      screen.getByRole("button", { name: /preview sub-tasks/i })
    );

    await waitFor(() => {
      expect(screen.getByText("Task one")).toBeInTheDocument();
      expect(screen.getByText("Task two")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /create tickets/i }));

    await waitFor(() => {
      expect(mockCreateTicketsBulkRequest).toHaveBeenCalledWith({
        projectId: "project-1",
        payload: [
          {
            title: "Task one",
            description: "First task",
            priority: "medium",
            acceptanceCriteria: [
              "Criterion one",
              "Criterion two",
              "Criterion three",
            ],
          },
          {
            title: "Task two",
            description: "Second task",
            priority: "high",
            acceptanceCriteria: [
              "Criterion one",
              "Criterion two",
              "Criterion three",
            ],
          },
        ],
      });
      expect(onTicketsCreated).toHaveBeenCalledWith(createdTickets);
      expect(screen.getByText("2 ticket(s) created.")).toBeInTheDocument();
    });
  });
});
