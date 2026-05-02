import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TicketCard } from "@/components/TicketCard";
import type { Ticket } from "@/lib/api";

describe("TicketCard", () => {
  const mockOnOpen = vi.fn();
  const mockOnMenuAction = vi.fn();
  const baseTicket: Ticket = {
    id: "ticket-1",
    ticketNumber: 1,
    ticketKey: "DD-01",
    title: "Test Ticket Title",
    description: "Test ticket description",
    acceptanceCriteria: ["Criterion one"],
    completedAcceptanceCriteria: [],
    labels: ["frontend", "release"],
    dueDate: "2026-05-12T00:00:00.000Z",
    status: "todo",
    priority: "medium",
    projectId: "project-1",
    assigneeId: "user-1",
    assignee: {
      id: "user-1",
      name: "John Doe",
      email: "john@example.com",
    },
    activities: [],
    createdAt: "2026-05-01T10:00:00.000Z",
    updatedAt: "2026-05-01T10:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the upgraded card metadata", () => {
    render(
      <TicketCard
        isDragging={false}
        onMenuAction={mockOnMenuAction}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    );

    expect(screen.getByText("Test Ticket Title")).toBeInTheDocument();
    expect(screen.getByText("Medium")).toBeInTheDocument();
    expect(screen.getByText("DD-01")).toBeInTheDocument();
    expect(screen.getByText("JD")).toBeInTheDocument();
    expect(screen.getByTitle("frontend")).toBeInTheDocument();
  });

  it("uses fallback initials when unassigned", () => {
    render(
      <TicketCard
        isDragging={false}
        onMenuAction={mockOnMenuAction}
        onOpen={mockOnOpen}
        ticket={{ ...baseTicket, assignee: null, assigneeId: null }}
      />
    );

    expect(screen.getByText("UN")).toBeInTheDocument();
  });

  it("opens the ticket from click and keyboard", async () => {
    const user = userEvent.setup();

    render(
      <TicketCard
        isDragging={false}
        onMenuAction={mockOnMenuAction}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    );

    const ticketCard = screen.getByRole("button", {
      name: /test ticket title/i,
    });

    await user.click(ticketCard);
    ticketCard.focus();
    await user.keyboard("{Enter}");

    expect(mockOnOpen).toHaveBeenCalledWith("ticket-1");
    expect(mockOnOpen).toHaveBeenCalledTimes(2);
  });

  it("routes hover menu actions", async () => {
    const user = userEvent.setup();

    render(
      <TicketCard
        isDragging={false}
        onMenuAction={mockOnMenuAction}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    );

    await user.click(screen.getByRole("button", { name: "duplicate" }));

    expect(mockOnMenuAction).toHaveBeenCalledWith(baseTicket, "duplicate");
  });

  it("applies dragging styles when active", () => {
    render(
      <TicketCard
        isDragging
        onMenuAction={mockOnMenuAction}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    );

    expect(
      screen.getByRole("button", { name: /test ticket title/i })
    ).toHaveClass("drag-ghost", "z-10");
  });
});
