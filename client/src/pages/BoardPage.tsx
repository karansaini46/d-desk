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
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { Link, useParams } from "react-router-dom";
import { AIBreakdownModal } from "@/components/AIBreakdownModal";
import {
  createTicketRequest,
  deleteTicketRequest,
  listTicketsRequest,
  updateTicketRequest,
  type CreateTicketPayload,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
  type UpdateTicketPayload,
} from "@/lib/api";
import {
  ensureSocketConnection,
  joinProjectRoom,
  leaveProjectRoom,
} from "@/lib/socket";

type BoardColumn = {
  status: TicketStatus;
  title: string;
};

type TicketForm = {
  title: string;
  description: string;
  acceptanceCriteriaText: string;
  status: TicketStatus;
  priority: TicketPriority;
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
const priorityOptions: TicketPriority[] = ["low", "medium", "high"];
const saveDebounceMs = 450;

function getTicketsQueryKey(projectId: string) {
  return ["project-tickets", projectId] as const;
}

function upsertTicket(tickets: Ticket[], nextTicket: Ticket): Ticket[] {
  const ticketIndex = tickets.findIndex(
    (ticket) => ticket.id === nextTicket.id
  );

  if (ticketIndex === -1) {
    return [...tickets, nextTicket];
  }

  return tickets.map((ticket) =>
    ticket.id === nextTicket.id ? nextTicket : ticket
  );
}

function getDisplayError(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function getTicketForm(ticket: Ticket): TicketForm {
  return {
    title: ticket.title,
    description: ticket.description ?? "",
    acceptanceCriteriaText: ticket.acceptanceCriteria.join("\n"),
    status: ticket.status,
    priority: ticket.priority,
  };
}

function getAcceptanceCriteriaFromText(value: string): string[] {
  return value
    .split("\n")
    .map((criterion) => criterion.trim())
    .filter(Boolean);
}

function areStringArraysEqual(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function getTicketPatch(ticket: Ticket, form: TicketForm): UpdateTicketPayload {
  const patch: UpdateTicketPayload = {};
  const title = form.title.trim();
  const description = form.description.trim();
  const acceptanceCriteria = getAcceptanceCriteriaFromText(
    form.acceptanceCriteriaText
  );

  if (title !== ticket.title) {
    patch.title = title;
  }

  if (description !== (ticket.description ?? "")) {
    patch.description = description || null;
  }

  if (!areStringArraysEqual(acceptanceCriteria, ticket.acceptanceCriteria)) {
    patch.acceptanceCriteria = acceptanceCriteria;
  }

  if (form.status !== ticket.status) {
    patch.status = form.status;
  }

  if (form.priority !== ticket.priority) {
    patch.priority = form.priority;
  }

  return patch;
}

function hasPatchValues(payload: UpdateTicketPayload): boolean {
  return Object.keys(payload).length > 0;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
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

export function TicketCard({
  isDragging,
  onOpen,
  ticket,
}: {
  isDragging: boolean;
  onOpen: (ticketId: string) => void;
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
      {...attributes}
      className={`touch-none rounded-lg border border-slate-700 bg-slate-900 p-4 text-left shadow-lg shadow-slate-950/20 transition hover:border-teal-400/80 focus:outline-none focus:ring-2 focus:ring-teal-300 ${
        isDragging ? "z-10 opacity-80 ring-2 ring-teal-300" : ""
      }`}
      onClick={() => onOpen(ticket.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(ticket.id);
        }
      }}
      ref={setNodeRef}
      role="button"
      style={style}
      tabIndex={0}
      {...listeners}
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

      {ticket.acceptanceCriteria.length > 0 ? (
        <p className="mt-3 text-xs font-medium text-teal-200">
          {ticket.acceptanceCriteria.length} acceptance{" "}
          {ticket.acceptanceCriteria.length === 1 ? "criterion" : "criteria"}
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

export function BoardColumnView({
  activeTicketId,
  column,
  onOpenTicket,
  tickets,
}: {
  activeTicketId: string | null;
  column: BoardColumn;
  onOpenTicket: (ticketId: string) => void;
  tickets: Ticket[];
}) {
  const { isOver, setNodeRef } = useDroppable({ id: column.status });

  return (
    <section
      aria-label={column.title}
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
              onOpen={onOpenTicket}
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

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/60 px-3 py-2">
      <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 break-words text-sm text-slate-200">{value}</dd>
    </div>
  );
}

function TicketDetailPanel({
  isDeleting,
  isSaving,
  onClose,
  onDelete,
  onSave,
  ticket,
}: {
  isDeleting: boolean;
  isSaving: boolean;
  onClose: () => void;
  onDelete: (ticketId: string) => void;
  onSave: (ticketId: string, payload: UpdateTicketPayload) => void;
  ticket: Ticket;
}) {
  const [form, setForm] = useState<TicketForm>(() => getTicketForm(ticket));
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ticketIdRef = useRef(ticket.id);

  const clearPendingSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
  }, []);

  const currentPatch = useMemo(
    () => getTicketPatch(ticket, form),
    [form, ticket]
  );
  const hasUnsavedChanges =
    hasPendingChanges || hasPatchValues(currentPatch) || isSaving || isDeleting;

  const requestClose = useCallback(() => {
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard unsaved ticket changes?")
    ) {
      return;
    }

    clearPendingSave();
    onClose();
  }, [clearPendingSave, hasUnsavedChanges, onClose]);

  const scheduleSave = useCallback(() => {
    clearPendingSave();

    if (!form.title.trim()) {
      setHasPendingChanges(true);
      return;
    }

    const payload = getTicketPatch(ticket, form);

    if (!hasPatchValues(payload)) {
      setHasPendingChanges(false);
      return;
    }

    setHasPendingChanges(true);
    saveTimeoutRef.current = setTimeout(() => {
      saveTimeoutRef.current = null;
      onSave(ticket.id, payload);
    }, saveDebounceMs);
  }, [clearPendingSave, form, onSave, ticket]);

  useEffect(() => {
    if (ticketIdRef.current !== ticket.id) {
      ticketIdRef.current = ticket.id;
      setForm(getTicketForm(ticket));
      setHasPendingChanges(false);
      clearPendingSave();
    }
  }, [clearPendingSave, ticket]);

  useEffect(() => {
    if (!isSaving && !saveTimeoutRef.current) {
      setHasPendingChanges(hasPatchValues(getTicketPatch(ticket, form)));
    }
  }, [form, isSaving, ticket]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      clearPendingSave();
    };
  }, [clearPendingSave, requestClose]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/70">
      <button
        aria-label="Close ticket details"
        className="hidden flex-1 cursor-default sm:block"
        onClick={requestClose}
        type="button"
      />

      <aside
        aria-label="Ticket details"
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-slate-950 shadow-2xl shadow-slate-950 sm:w-[32rem]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-teal-300">
              Ticket
            </p>
            <h2 className="mt-2 text-xl font-bold leading-tight text-white">
              Details
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-400">
              {isDeleting
                ? "Deleting..."
                : isSaving
                  ? "Saving..."
                  : hasUnsavedChanges
                    ? "Unsaved"
                    : "Saved"}
            </span>
            <button
              className="rounded-md border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-100 transition hover:border-teal-300 hover:text-teal-200"
              onClick={requestClose}
              type="button"
            >
              Close
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="space-y-5">
            <label className="block">
              <span className="text-sm font-semibold text-slate-200">
                Title
              </span>
              <input
                className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-base text-white outline-none transition focus:border-teal-300"
                onBlur={scheduleSave}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                value={form.title}
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-200">
                Description
              </span>
              <textarea
                className="mt-2 min-h-40 w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm leading-6 text-white outline-none transition focus:border-teal-300"
                onBlur={scheduleSave}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                value={form.description}
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-200">
                Acceptance criteria
              </span>
              <textarea
                className="mt-2 min-h-32 w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-teal-300"
                onBlur={scheduleSave}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    acceptanceCriteriaText: event.target.value,
                  }))
                }
                placeholder="One criterion per line"
                value={form.acceptanceCriteriaText}
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-semibold text-slate-200">
                  Status
                </span>
                <select
                  className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none transition focus:border-teal-300"
                  onBlur={scheduleSave}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      status: event.target.value as TicketStatus,
                    }))
                  }
                  value={form.status}
                >
                  {boardColumns.map((column) => (
                    <option key={column.status} value={column.status}>
                      {column.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-200">
                  Priority
                </span>
                <select
                  className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm capitalize text-white outline-none transition focus:border-teal-300"
                  onBlur={scheduleSave}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      priority: event.target.value as TicketPriority,
                    }))
                  }
                  value={form.priority}
                >
                  {priorityOptions.map((priority) => (
                    <option key={priority} value={priority}>
                      {priority}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <dl className="grid gap-3">
              <DetailRow label="Ticket ID" value={ticket.id} />
              <DetailRow label="Project ID" value={ticket.projectId} />
              <DetailRow
                label="Assignee ID"
                value={ticket.assigneeId ?? "None"}
              />
              <DetailRow
                label="Assignee"
                value={
                  ticket.assignee
                    ? `${ticket.assignee.name} (${ticket.assignee.email})`
                    : "Unassigned"
                }
              />
              <DetailRow label="Created" value={formatDate(ticket.createdAt)} />
              <DetailRow label="Updated" value={formatDate(ticket.updatedAt)} />
            </dl>
          </div>
        </div>

        <footer className="border-t border-slate-800 px-5 py-4">
          <button
            className="rounded-md border border-rose-500/70 px-4 py-2.5 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:border-slate-700 disabled:text-slate-500"
            disabled={isDeleting}
            onClick={() => {
              if (window.confirm("Delete this ticket?")) {
                onDelete(ticket.id);
              }
            }}
            type="button"
          >
            {isDeleting ? "Deleting..." : "Delete ticket"}
          </button>
        </footer>
      </aside>
    </div>
  );
}

function TicketCreatePanel({
  error,
  isCreating,
  onClose,
  onCreate,
}: {
  error: string | null;
  isCreating: boolean;
  onClose: () => void;
  onCreate: (payload: CreateTicketPayload) => void;
}) {
  const [form, setForm] = useState<TicketForm>({
    title: "",
    description: "",
    acceptanceCriteriaText: "",
    status: "todo",
    priority: "medium",
  });
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const title = form.title.trim();

    if (!title) {
      setValidationError("Title is required.");
      return;
    }

    setValidationError(null);
    onCreate({
      title,
      description: form.description.trim() || null,
      acceptanceCriteria: getAcceptanceCriteriaFromText(
        form.acceptanceCriteriaText
      ),
      status: form.status,
      priority: form.priority,
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/70">
      <button
        aria-label="Close new ticket"
        className="hidden flex-1 cursor-default sm:block"
        onClick={onClose}
        type="button"
      />

      <aside
        aria-label="New ticket"
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-slate-950 shadow-2xl shadow-slate-950 sm:w-[32rem]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-teal-300">
              Ticket
            </p>
            <h2 className="mt-2 text-xl font-bold leading-tight text-white">
              New ticket
            </h2>
          </div>

          <button
            className="rounded-md border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-100 transition hover:border-teal-300 hover:text-teal-200"
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </header>

        <form
          className="flex flex-1 flex-col overflow-hidden"
          onSubmit={handleSubmit}
        >
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <div className="space-y-5">
              <label className="block">
                <span className="text-sm font-semibold text-slate-200">
                  Title
                </span>
                <input
                  className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-base text-white outline-none transition focus:border-teal-300"
                  maxLength={160}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                  value={form.title}
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-200">
                  Description
                </span>
                <textarea
                  className="mt-2 min-h-36 w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm leading-6 text-white outline-none transition focus:border-teal-300"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  value={form.description}
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-200">
                  Acceptance criteria
                </span>
                <textarea
                  className="mt-2 min-h-32 w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-teal-300"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      acceptanceCriteriaText: event.target.value,
                    }))
                  }
                  placeholder="One criterion per line"
                  value={form.acceptanceCriteriaText}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-semibold text-slate-200">
                    Status
                  </span>
                  <select
                    className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none transition focus:border-teal-300"
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        status: event.target.value as TicketStatus,
                      }))
                    }
                    value={form.status}
                  >
                    {boardColumns.map((column) => (
                      <option key={column.status} value={column.status}>
                        {column.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-slate-200">
                    Priority
                  </span>
                  <select
                    className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm capitalize text-white outline-none transition focus:border-teal-300"
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        priority: event.target.value as TicketPriority,
                      }))
                    }
                    value={form.priority}
                  >
                    {priorityOptions.map((priority) => (
                      <option key={priority} value={priority}>
                        {priority}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {validationError ? (
                <p className="rounded-md border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">
                  {validationError}
                </p>
              ) : null}

              {error ? (
                <p className="rounded-md border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">
                  {error}
                </p>
              ) : null}
            </div>
          </div>

          <footer className="flex flex-col-reverse gap-3 border-t border-slate-800 px-5 py-4 sm:flex-row sm:items-center sm:justify-end">
            <button
              className="rounded-md border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-teal-300 hover:text-teal-200"
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="rounded-md bg-teal-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
              disabled={isCreating}
              type="submit"
            >
              {isCreating ? "Creating..." : "Create ticket"}
            </button>
          </footer>
        </form>
      </aside>
    </div>
  );
}

export function BoardPage() {
  const { id } = useParams();
  const projectId = id ?? "";
  const queryClient = useQueryClient();
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreatePanelOpen, setIsCreatePanelOpen] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const didDragRef = useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );
  const queryKey = useMemo(() => getTicketsQueryKey(projectId), [projectId]);

  const ticketsQuery = useQuery({
    queryKey,
    queryFn: () => listTicketsRequest(projectId),
    enabled: projectId.length > 0,
  });

  useEffect(() => {
    if (!projectId) {
      return;
    }

    const socket = ensureSocketConnection();

    if (!socket) {
      return;
    }

    const handleTicketCreated = (payload: {
      projectId: string;
      ticket: Ticket;
    }) => {
      if (payload.projectId !== projectId) {
        return;
      }

      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        upsertTicket(currentTickets, payload.ticket)
      );
    };

    const handleTicketUpdated = (payload: {
      projectId: string;
      ticket: Ticket;
    }) => {
      if (payload.projectId !== projectId) {
        return;
      }

      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        upsertTicket(currentTickets, payload.ticket)
      );
    };

    const handleTicketDeleted = (payload: {
      projectId: string;
      ticketId: string;
    }) => {
      if (payload.projectId !== projectId) {
        return;
      }

      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        currentTickets.filter((ticket) => ticket.id !== payload.ticketId)
      );
      setSelectedTicketId((currentTicketId) =>
        currentTicketId === payload.ticketId ? null : currentTicketId
      );
    };

    socket.on("ticket:created", handleTicketCreated);
    socket.on("ticket:updated", handleTicketUpdated);
    socket.on("ticket:deleted", handleTicketDeleted);

    const handleConnect = () => {
      joinProjectRoom(projectId, (payload) => {
        if (!payload.ok) {
          setMutationError(payload.error ?? "Unable to join project updates.");
        }
      });
    };

    socket.on("connect", handleConnect);

    joinProjectRoom(projectId, (payload) => {
      if (!payload.ok) {
        setMutationError(payload.error ?? "Unable to join project updates.");
      }
    });

    return () => {
      leaveProjectRoom(projectId);
      socket.off("connect", handleConnect);
      socket.off("ticket:created", handleTicketCreated);
      socket.off("ticket:updated", handleTicketUpdated);
      socket.off("ticket:deleted", handleTicketDeleted);
    };
  }, [projectId, queryClient, queryKey]);

  const createTicketMutation = useMutation<Ticket, Error, CreateTicketPayload>({
    mutationFn: (payload) => createTicketRequest({ projectId, payload }),
    onMutate: () => {
      setCreateError(null);
      setMutationError(null);
    },
    onError: (error) => {
      setCreateError(getDisplayError(error));
    },
    onSuccess: (createdTicket) => {
      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        upsertTicket(currentTickets, createdTicket)
      );
      setIsCreatePanelOpen(false);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const updateTicketMutation = useMutation<
    Ticket,
    Error,
    { payload: UpdateTicketPayload; ticketId: string },
    { previousTickets?: Ticket[] }
  >({
    mutationFn: ({ payload, ticketId }) =>
      updateTicketRequest({ projectId, ticketId, payload }),
    onMutate: async ({ payload, ticketId }) => {
      setMutationError(null);
      await queryClient.cancelQueries({ queryKey });
      const previousTickets = queryClient.getQueryData<Ticket[]>(queryKey);

      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        currentTickets.map((ticket) =>
          ticket.id === ticketId ? { ...ticket, ...payload } : ticket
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
        upsertTicket(currentTickets, updatedTicket)
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const deleteTicketMutation = useMutation<
    void,
    Error,
    { ticketId: string },
    { previousTickets?: Ticket[] }
  >({
    mutationFn: ({ ticketId }) => deleteTicketRequest({ projectId, ticketId }),
    onMutate: async ({ ticketId }) => {
      setMutationError(null);
      await queryClient.cancelQueries({ queryKey });
      const previousTickets = queryClient.getQueryData<Ticket[]>(queryKey);

      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        currentTickets.filter((ticket) => ticket.id !== ticketId)
      );
      setSelectedTicketId((currentTicketId) =>
        currentTicketId === ticketId ? null : currentTicketId
      );

      return { previousTickets };
    },
    onError: (error, _variables, context) => {
      if (context?.previousTickets) {
        queryClient.setQueryData(queryKey, context.previousTickets);
      }
      setMutationError(getDisplayError(error));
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
  const selectedTicket = useMemo(
    () => tickets.find((ticket) => ticket.id === selectedTicketId) ?? null,
    [selectedTicketId, tickets]
  );

  const handleDragStart = (event: DragStartEvent) => {
    didDragRef.current = true;
    setActiveTicketId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveTicketId(null);
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 0);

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

    updateTicketMutation.mutate({
      ticketId,
      payload: { status: nextStatus },
    });
  };

  const handleOpenTicket = (ticketId: string) => {
    if (didDragRef.current) {
      return;
    }

    setSelectedTicketId(ticketId);
  };

  const handleSaveTicket = useCallback(
    (ticketId: string, payload: UpdateTicketPayload) => {
      updateTicketMutation.mutate({ ticketId, payload });
    },
    [updateTicketMutation]
  );

  const handleCreateTicket = useCallback(
    (payload: CreateTicketPayload) => {
      createTicketMutation.mutate(payload);
    },
    [createTicketMutation]
  );

  const handleDeleteTicket = useCallback(
    (ticketId: string) => {
      deleteTicketMutation.mutate({ ticketId });
    },
    [deleteTicketMutation]
  );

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
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <button
              className="w-full rounded-md bg-teal-400 px-4 py-2.5 text-center font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 sm:w-auto"
              disabled={!projectId}
              onClick={() => {
                setCreateError(null);
                setIsCreatePanelOpen(true);
              }}
              type="button"
            >
              New ticket
            </button>
            <AIBreakdownModal disabled={!projectId} projectId={projectId} />
            <Link
              className="w-full rounded-md border border-slate-700 px-4 py-2.5 text-center font-medium text-slate-100 transition hover:border-teal-300 hover:text-teal-200 sm:w-auto"
              to="/dashboard"
            >
              Back to dashboard
            </Link>
          </div>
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
                    onOpenTicket={handleOpenTicket}
                    tickets={ticketsByStatus[column.status]}
                  />
                ))}
              </div>
            </div>
          </DndContext>
        ) : null}
      </section>

      {isCreatePanelOpen ? (
        <TicketCreatePanel
          error={createError}
          isCreating={createTicketMutation.isPending}
          onClose={() => setIsCreatePanelOpen(false)}
          onCreate={handleCreateTicket}
        />
      ) : null}

      {selectedTicket ? (
        <TicketDetailPanel
          isDeleting={deleteTicketMutation.isPending}
          isSaving={updateTicketMutation.isPending}
          onClose={() => setSelectedTicketId(null)}
          onDelete={handleDeleteTicket}
          onSave={handleSaveTicket}
          ticket={selectedTicket}
        />
      ) : null}
    </main>
  );
}
