import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useDroppable } from "@dnd-kit/core";
import { BoardColumnView } from "@/components/BoardColumnView";
import type { Ticket } from "@/lib/api";

describe("BoardColumnView", () => {
  const mockedUseDroppable = vi.mocked(useDroppable);
  const mockOnCancelAdd = vi.fn();
  const mockOnCreateTicket = vi.fn();
  const mockOnMenuAction = vi.fn();
  const mockOnOpenTicket = vi.fn();
  const mockOnStartAdd = vi.fn();
  const baseColumn = {
    status: "todo" as const,
    title: "Todo",
  };
  const baseTicket: Ticket = {
    id: "ticket-1",
    ticketNumber: 1,
    ticketKey: "DD-01",
    title: "Test Ticket",
    description: "Test description",
    acceptanceCriteria: ["Criterion one"],
    completedAcceptanceCriteria: [],
    labels: [],
    dueDate: null,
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
    mockedUseDroppable.mockReturnValue({
      isOver: false,
      setNodeRef: vi.fn(),
    } as ReturnType<typeof useDroppable>);
  });

  function renderColumn(
    options: Partial<Parameters<typeof BoardColumnView>[0]> = {}
  ) {
    return render(
      <BoardColumnView
        activeTicketId={null}
        addingStatus={null}
        column={baseColumn}
        isCreating={false}
        onCancelAdd={mockOnCancelAdd}
        onCreateTicket={mockOnCreateTicket}
        onMenuAction={mockOnMenuAction}
        onOpenTicket={mockOnOpenTicket}
        onStartAdd={mockOnStartAdd}
        tickets={[]}
        {...options}
      />
    );
  }

  it("renders the column title and count", () => {
    renderColumn({ tickets: [baseTicket] });

    expect(screen.getByText("Todo")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("shows an intentional empty state that starts inline creation", async () => {
    const user = userEvent.setup();

    renderColumn();

    await user.click(screen.getByRole("button", { name: /no tickets/i }));

    expect(mockOnStartAdd).toHaveBeenCalledWith("todo");
  });

  it("renders inline add input at the top of the column", async () => {
    const user = userEvent.setup();

    renderColumn({ addingStatus: "todo" });

    const input = screen.getByPlaceholderText("Ticket title...");
    await user.type(input, "New work{Enter}");

    expect(mockOnCreateTicket).toHaveBeenCalledWith("todo", "New work");
  });

  it("cancels inline add with Escape", async () => {
    const user = userEvent.setup();

    renderColumn({ addingStatus: "todo" });

    await user.keyboard("{Escape}");

    expect(mockOnCancelAdd).toHaveBeenCalled();
  });

  it("renders ticket cards", () => {
    renderColumn({ tickets: [baseTicket] });

    expect(screen.getByText("Test Ticket")).toBeInTheDocument();
    expect(screen.getByText("DD-01")).toBeInTheDocument();
  });

  it("applies the active droppable state", () => {
    mockedUseDroppable.mockReturnValue({
      isOver: true,
      setNodeRef: vi.fn(),
    } as ReturnType<typeof useDroppable>);

    renderColumn();

    expect(screen.getByRole("region")).toHaveClass("border-accent");
  });
});
