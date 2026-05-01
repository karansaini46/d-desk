import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { useDroppable } from "@dnd-kit/core";
import { BoardColumnView } from "@/pages/BoardPage";

describe("KanbanColumn", () => {
  const mockedUseDroppable = vi.mocked(useDroppable);
  const mockOnOpenTicket = vi.fn();
  const baseColumn = {
    status: "todo" as const,
    title: "Todo",
  };

  const baseTicket = {
    id: "ticket-1",
    title: "Test Ticket",
    description: "Test description",
    acceptanceCriteria: ["Criterion one"],
    status: "todo" as const,
    priority: "medium" as const,
    projectId: "project-1",
    assigneeId: "user-1",
    assignee: {
      id: "user-1",
      name: "John Doe",
      email: "john@example.com",
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseDroppable.mockReturnValue({
      isOver: false,
      setNodeRef: vi.fn(),
    } as ReturnType<typeof useDroppable>);
  });

  it("renders column title", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[]}
      />
    );

    expect(screen.getByText("Todo")).toBeInTheDocument();
  });

  it("renders ticket count badge", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[baseTicket]}
      />
    );

    const countBadge = screen.getByText("1");
    expect(countBadge).toBeInTheDocument();
    expect(countBadge).toHaveClass(
      "rounded-full",
      "bg-slate-800",
      "px-2.5",
      "py-1",
      "text-sm",
      "font-semibold",
      "text-slate-200"
    );
  });

  it("shows zero when no tickets", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[]}
      />
    );

    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("shows correct count for multiple tickets", () => {
    const multipleTickets = [
      baseTicket,
      { ...baseTicket, id: "ticket-2", title: "Ticket 2" },
      { ...baseTicket, id: "ticket-3", title: "Ticket 3" },
    ];

    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={multipleTickets}
      />
    );

    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("renders tickets when present", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[baseTicket]}
      />
    );

    expect(screen.getByText("Test Ticket")).toBeInTheDocument();
  });

  it("renders empty state when no tickets", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[]}
      />
    );

    // Should not render any ticket content
    expect(screen.queryByText("Test Ticket")).not.toBeInTheDocument();
  });

  it("handles different column statuses", () => {
    const columns = [
      { status: "todo" as const, title: "Todo" },
      { status: "in-progress" as const, title: "In Progress" },
      { status: "done" as const, title: "Done" },
    ];

    columns.forEach((column) => {
      const { unmount } = render(
        <BoardColumnView
          activeTicketId={null}
          column={column}
          onOpenTicket={mockOnOpenTicket}
          tickets={[{ ...baseTicket, status: column.status }]}
        />
      );

      expect(
        screen.getByRole("heading", { name: column.title })
      ).toBeInTheDocument();
      expect(screen.getByText("1")).toBeInTheDocument();
      unmount();
    });
  });

  it("applies hover border when isOver is true", () => {
    mockedUseDroppable.mockReturnValue({
      isOver: true,
      setNodeRef: vi.fn(),
    } as ReturnType<typeof useDroppable>);

    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[]}
      />
    );

    const column =
      screen.getByRole("region") || screen.getByText("Todo").closest("section");
    expect(column).toHaveClass("border-teal-300");
  });

  it("applies default border when isOver is false", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[]}
      />
    );

    const column =
      screen.getByRole("region") || screen.getByText("Todo").closest("section");
    expect(column).toHaveClass("border-slate-800");
  });

  it("has correct styling classes", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[]}
      />
    );

    const column =
      screen.getByRole("region") || screen.getByText("Todo").closest("section");
    expect(column).toHaveClass(
      "flex",
      "min-h-[32rem]",
      "w-[18rem]",
      "shrink-0",
      "flex-col",
      "rounded-lg",
      "border",
      "bg-slate-900/70",
      "sm:w-[20rem]",
      "lg:w-auto",
      "lg:min-w-0"
    );
  });

  it("renders header with correct structure", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[]}
      />
    );

    const header = screen.getByText("Todo").closest("header");
    expect(header).toBeInTheDocument();
    expect(header).toHaveClass(
      "flex",
      "items-center",
      "justify-between",
      "border-b",
      "border-slate-800",
      "px-4",
      "py-3"
    );
  });

  it("renders ticket container with correct structure", () => {
    render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[baseTicket]}
      />
    );

    const ticketContainer = screen
      .getByText("Test Ticket")
      .closest("article")?.parentElement;
    expect(ticketContainer).toBeInTheDocument();
    expect(ticketContainer).toHaveClass(
      "flex",
      "flex-1",
      "flex-col",
      "gap-3",
      "p-3"
    );
  });

  it("updates count when tickets change", () => {
    const { rerender } = render(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[baseTicket]}
      />
    );

    expect(screen.getByText("1")).toBeInTheDocument();

    // Rerender with more tickets
    rerender(
      <BoardColumnView
        activeTicketId={null}
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={[baseTicket, { ...baseTicket, id: "ticket-2" }]}
      />
    );

    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("passes correct props to TicketCard components", () => {
    const tickets = [baseTicket, { ...baseTicket, id: "ticket-2" }];

    render(
      <BoardColumnView
        activeTicketId="ticket-1"
        column={baseColumn}
        onOpenTicket={mockOnOpenTicket}
        tickets={tickets}
      />
    );

    // Should render both tickets
    expect(screen.getAllByText("Test Ticket")).toHaveLength(2);
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });
});
