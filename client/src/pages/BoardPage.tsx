import {
  DndContext,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  type DragStartEvent,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "@/lib/api";

type TicketStatus = "todo" | "in-progress" | "done";
type TicketPriority = "low" | "medium" | "high";

type Ticket = {
  id: string;
  title: string;
  description: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  projectId: string;
  assigneeId: string | null;
  assignee: {
    id: string;
    email: string;
    name: string;
  } | null;
  createdAt: string;
  updatedAt: string;
};

type BoardColumn = {
  status: TicketStatus;
  title: string;
};

const boardColumns: BoardColumn[] = [
  { status: "todo", title: "Todo" },
  { status: "in-progress", title: "In Progress" },
  { status: "done", title: "Done" },
];
const validStatuses = new Set<TicketStatus>(
  boardColumns.map((column) => column.status)
);
const statusTitles = new Map(
  boardColumns.map((column) => [column.status, column.title])
);

function getTicketsQueryKey(projectId: string) {
  return ["project-tickets", projectId] as const;
}

function getDisplayError(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

async function listTickets(projectId: string): Promise<Ticket[]> {
  const response = await api.get<{ tickets: Ticket[] }>(
    `/projects/${projectId}/tickets`
  );
  return response.data.tickets;
}

async function updateTicketStatus({
  projectId,
  status,
  ticketId,
}: {
  projectId: string;
  status: TicketStatus;
  ticketId: string;
}): Promise<Ticket> {
  const response = await api.patch<{ ticket: Ticket }>(
    `/projects/${projectId}/tickets/${ticketId}`,
    { status }
  );
  return response.data.ticket;
}

function groupTicketsByStatus(tickets: Ticket[]) {
  return boardColumns.reduce<Record<TicketStatus, Ticket[]>>(
    (groups, column) => {
      groups[column.status] = tickets.filter(
        (ticket) => ticket.status === column.status
      );
      return groups;
    },
    {
      todo: [],
      "in-progress": [],
      done: [],
    }
  );
}

function TicketCard({
  isDragging,
  ticket,
}: {
  isDragging: boolean;
  ticket: Ticket;
}) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: ticket.id,
    data: { status: ticket.status },
  });
  const style: CSSProperties = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
  };

  return (
    <article
      className={`touch-none rounded-lg border border-slate-700 bg-slate-900 p-4 shadow-lg shadow-slate-950/20 transition ${
        isDragging ? "z-10 opacity-80 ring-2 ring-teal-300" : ""
      }`}
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold leading-snug text-white">
          {ticket.title}
        </h3>
        <span className="shrink-0 rounded-full border border-slate-700 px-2 py-1 text-xs font-semibold uppercase text-slate-300">
          {ticket.priority}
        </span>
      </div>

      {ticket.description ? (
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-300">
          {ticket.description}
        </p>
      ) : null}

      <div className="mt-4 flex items-center justify-between gap-3 text-xs text-slate-400">
        <span>{statusTitles.get(ticket.status)}</span>
        <span className="truncate text-right">
          {ticket.assignee?.name ?? "Unassigned"}
        </span>
      </div>
    </article>
  );
}

function BoardColumnView({
  activeTicketId,
  column,
  tickets,
}: {
  activeTicketId: string | null;
  column: BoardColumn;
  tickets: Ticket[];
}) {
  const { isOver, setNodeRef } = useDroppable({ id: column.status });

  return (
    <section
      className={`flex min-h-[32rem] w-[18rem] shrink-0 flex-col rounded-lg border bg-slate-900/70 sm:w-[20rem] lg:w-auto lg:min-w-0 ${
        isOver ? "border-teal-300" : "border-slate-800"
      }`}
      ref={setNodeRef}
    >
      <header className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-200">
          {column.title}
        </h2>
        <span className="rounded-full bg-slate-800 px-2.5 py-1 text-sm font-semibold text-slate-200">
          {tickets.length}
        </span>
      </header>

      <div className="flex flex-1 flex-col gap-3 p-3">
        {tickets.length > 0 ? (
          tickets.map((ticket) => (
            <TicketCard
              isDragging={activeTicketId === ticket.id}
              key={ticket.id}
              ticket={ticket}
            />
          ))
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-slate-700 px-4 py-8 text-center text-sm text-slate-500">
            No tickets
          </div>
        )}
      </div>
    </section>
  );
}

export function BoardPage() {
  const { id } = useParams();
  const projectId = id ?? "";
  const queryClient = useQueryClient();
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );
  const queryKey = getTicketsQueryKey(projectId);

  const ticketsQuery = useQuery({
    queryKey,
    queryFn: () => listTickets(projectId),
    enabled: projectId.length > 0,
  });

  const updateStatusMutation = useMutation<
    Ticket,
    Error,
    { status: TicketStatus; ticketId: string },
    { previousTickets?: Ticket[] }
  >({
    mutationFn: ({ status, ticketId }) =>
      updateTicketStatus({ projectId, ticketId, status }),
    onMutate: async ({ status, ticketId }) => {
      setMutationError(null);
      await queryClient.cancelQueries({ queryKey });
      const previousTickets = queryClient.getQueryData<Ticket[]>(queryKey);

      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        currentTickets.map((ticket) =>
          ticket.id === ticketId ? { ...ticket, status } : ticket
        )
      );

      return { previousTickets };
    },
    onError: (error, _variables, context) => {
      if (context?.previousTickets) {
        queryClient.setQueryData(queryKey, context.previousTickets);
      }
      setMutationError(getDisplayError(error));
    },
    onSuccess: (updatedTicket) => {
      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        currentTickets.map((ticket) =>
          ticket.id === updatedTicket.id ? updatedTicket : ticket
        )
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);
  const ticketsByStatus = useMemo(
    () => groupTicketsByStatus(tickets),
    [tickets]
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveTicketId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveTicketId(null);

    const ticketId = String(event.active.id);
    const nextStatus = String(event.over?.id ?? "") as TicketStatus;
    const ticket = tickets.find((item) => item.id === ticketId);

    if (
      !ticket ||
      !validStatuses.has(nextStatus) ||
      ticket.status === nextStatus
    ) {
      return;
    }

    updateStatusMutation.mutate({ ticketId, status: nextStatus });
  };

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-6 text-slate-50 sm:px-6 lg:px-8">
      <section className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-7xl flex-col gap-6">
        <div className="flex flex-col gap-4 border-b border-slate-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-teal-300">
              Project Board
            </p>
            <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
              Ticket workflow
            </h1>
          </div>
          <Link
            className="w-full rounded-md border border-slate-700 px-4 py-2.5 text-center font-medium text-slate-100 transition hover:border-teal-300 hover:text-teal-200 sm:w-auto"
            to="/dashboard"
          >
            Back to dashboard
          </Link>
        </div>

        {ticketsQuery.isLoading ? (
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-6 text-slate-300">
            Loading tickets...
          </div>
        ) : null}

        {ticketsQuery.isError ? (
          <div className="rounded-lg border border-red-900/70 bg-red-950/40 p-6 text-red-100">
            {getDisplayError(ticketsQuery.error)}
          </div>
        ) : null}

        {mutationError ? (
          <div className="rounded-lg border border-amber-700/70 bg-amber-950/40 p-4 text-sm text-amber-100">
            {mutationError}
          </div>
        ) : null}

        {!ticketsQuery.isLoading && !ticketsQuery.isError ? (
          <DndContext
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            onDragStart={handleDragStart}
            sensors={sensors}
          >
            <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
              <div className="flex min-w-max gap-4 lg:grid lg:min-w-0 lg:grid-cols-3">
                {boardColumns.map((column) => (
                  <BoardColumnView
                    activeTicketId={activeTicketId}
                    column={column}
                    key={column.status}
                    tickets={ticketsByStatus[column.status]}
                  />
                ))}
              </div>
            </div>
          </DndContext>
        ) : null}
      </section>
    </main>
  );
}
