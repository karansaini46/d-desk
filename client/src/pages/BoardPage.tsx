import {
  DndContext,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  type DragStartEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { AIBreakdownModal } from "@/components/AIBreakdownModal";
import {
  BoardColumnView,
  type BoardColumn,
} from "@/components/BoardColumnView";
import { CommandPalette } from "@/components/CommandPalette";
import { NotificationsDropdown } from "@/components/NotificationsDropdown";
import { ProjectChatPanel } from "@/components/ProjectChatPanel";
import { ProjectTeamModal } from "@/components/ProjectTeamModal";
import { ShortcutsModal } from "@/components/ShortcutsModal";
import { TicketDetailPanel } from "@/components/TicketDetailPanel";
import { TicketListView } from "@/components/TicketListView";
import type { TicketMenuAction } from "@/components/TicketCard";
import { priorityLabels } from "@/components/format";
import {
  createTicketRequest,
  deleteTicketRequest,
  duplicateTicketRequest,
  getProjectTeamRequest,
  listProjectsRequest,
  listTicketsRequest,
  updateProjectRequest,
  updateTicketRequest,
  type Project,
  type ProjectTeam,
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

export { BoardColumnView } from "@/components/BoardColumnView";
export { TicketCard } from "@/components/TicketCard";

type ViewMode = "board" | "list";

const boardColumns: BoardColumn[] = [
  { status: "todo", title: "Todo" },
  { status: "in-progress", title: "In Progress" },
  { status: "done", title: "Done" },
  { status: "cancelled", title: "Cancelled" },
];
const validStatuses = new Set<TicketStatus>(
  boardColumns.map((column) => column.status)
);
const priorityFilterOptions: Array<TicketPriority | "all"> = [
  "all",
  "low",
  "medium",
  "high",
  "urgent",
];
const projectsQueryKey = ["projects"] as const;

function getTicketsQueryKey(projectId: string) {
  return ["project-tickets", projectId] as const;
}

function getProjectTeamQueryKey(projectId: string) {
  return ["project-team", projectId] as const;
}

function getDisplayError(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function upsertTicket(tickets: Ticket[], nextTicket: Ticket): Ticket[] {
  const withoutPending = tickets.filter(
    (ticket) =>
      !ticket.id.startsWith("pending-") ||
      ticket.ticketKey !== nextTicket.ticketKey
  );
  const ticketIndex = withoutPending.findIndex(
    (ticket) => ticket.id === nextTicket.id
  );

  if (ticketIndex === -1) {
    return [...withoutPending, nextTicket];
  }

  return withoutPending.map((ticket) =>
    ticket.id === nextTicket.id ? nextTicket : ticket
  );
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
      cancelled: [],
    }
  );
}

function isEditingElement(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function createOptimisticTicket({
  projectId,
  status,
  ticketNumber,
  title,
}: {
  projectId: string;
  status: TicketStatus;
  ticketNumber: number;
  title: string;
}): Ticket {
  const now = new Date().toISOString();

  return {
    id: `pending-${Date.now()}`,
    ticketNumber,
    ticketKey: `DD-${String(ticketNumber).padStart(2, "0")}`,
    title,
    description: null,
    acceptanceCriteria: [],
    completedAcceptanceCriteria: [],
    labels: [],
    dueDate: null,
    status,
    priority: "medium",
    projectId,
    assigneeId: null,
    assignee: null,
    activities: [
      {
        id: `pending-activity-${Date.now()}`,
        message: "Created",
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function BoardPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const projectId = id ?? "";
  const queryClient = useQueryClient();
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [addingStatus, setAddingStatus] = useState<TicketStatus | null>(() =>
    searchParams.get("newTicket") === "1" ? "todo" : null
  );
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isProjectNameEditing, setIsProjectNameEditing] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isTeamOpen, setIsTeamOpen] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | "all">(
    "all"
  );
  const [projectNameDraft, setProjectNameDraft] = useState("");
  const [search, setSearch] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(() =>
    searchParams.get("ticket")
  );
  const [viewMode, setViewMode] = useState<ViewMode>("board");
  const didDragRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );
  const queryKey = useMemo(() => getTicketsQueryKey(projectId), [projectId]);
  const teamQueryKey = useMemo(
    () => getProjectTeamQueryKey(projectId),
    [projectId]
  );

  const projectsQuery = useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjectsRequest,
  });
  const teamQuery = useQuery({
    queryKey: teamQueryKey,
    queryFn: () => getProjectTeamRequest(projectId),
    enabled: projectId.length > 0,
  });
  const ticketsQuery = useQuery({
    queryKey,
    queryFn: () => listTicketsRequest(projectId),
    enabled: projectId.length > 0,
  });
  const projects = useMemo(
    () => projectsQuery.data ?? [],
    [projectsQuery.data]
  );
  const project = projects.find((item) => item.id === projectId) ?? null;
  const isProjectOwner = project?.currentUserRole === "owner";
  const users = useMemo(() => {
    if (!teamQuery.data) {
      return [];
    }

    return [
      teamQuery.data.owner,
      ...teamQuery.data.members.map((member) => member.user),
    ];
  }, [teamQuery.data]);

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
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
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
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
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
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    };
    const handleProjectUpdated = (payload: {
      project: Pick<Project, "id" | "name" | "description" | "updatedAt">;
    }) => {
      queryClient.setQueryData<Project[]>(projectsQueryKey, (current = []) =>
        current.map((currentProject) =>
          currentProject.id === payload.project.id
            ? { ...currentProject, ...payload.project }
            : currentProject
        )
      );
    };
    const handleTeamUpdated = (payload: {
      projectId: string;
      team: ProjectTeam;
    }) => {
      if (payload.projectId !== projectId) {
        return;
      }

      queryClient.setQueryData(teamQueryKey, payload.team);
    };
    const handleConnect = () => {
      joinProjectRoom(projectId, (payload) => {
        if (!payload.ok) {
          setMutationError(payload.error ?? "Unable to join project updates.");
        }
      });
    };

    socket.on("ticket:created", handleTicketCreated);
    socket.on("ticket:updated", handleTicketUpdated);
    socket.on("ticket:deleted", handleTicketDeleted);
    socket.on("project:updated", handleProjectUpdated);
    socket.on("project:team-updated", handleTeamUpdated);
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
      socket.off("project:updated", handleProjectUpdated);
      socket.off("project:team-updated", handleTeamUpdated);
    };
  }, [projectId, queryClient, queryKey, teamQueryKey]);

  const createTicketMutation = useMutation<
    Ticket,
    Error,
    { status: TicketStatus; title: string },
    { optimisticId?: string; previousTickets?: Ticket[] }
  >({
    mutationFn: ({ status, title }) =>
      createTicketRequest({
        projectId,
        payload: {
          title,
          status,
          priority: "medium",
        },
      }),
    onMutate: async ({ status, title }) => {
      setCreateError(null);
      setMutationError(null);
      await queryClient.cancelQueries({ queryKey });
      const previousTickets = queryClient.getQueryData<Ticket[]>(queryKey);
      const currentTickets = previousTickets ?? [];
      const nextNumber =
        Math.max(0, ...currentTickets.map((ticket) => ticket.ticketNumber)) + 1;
      const optimisticTicket = createOptimisticTicket({
        projectId,
        status,
        ticketNumber: nextNumber,
        title,
      });

      queryClient.setQueryData<Ticket[]>(queryKey, [
        ...currentTickets,
        optimisticTicket,
      ]);

      return {
        optimisticId: optimisticTicket.id,
        previousTickets,
      };
    },
    onError: (error, _variables, context) => {
      if (context?.previousTickets) {
        queryClient.setQueryData(queryKey, context.previousTickets);
      }

      setCreateError(getDisplayError(error));
    },
    onSuccess: (createdTicket, _variables, context) => {
      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        upsertTicket(
          currentTickets.filter(
            (ticket) => ticket.id !== context?.optimisticId
          ),
          createdTicket
        )
      );
      setAddingStatus(null);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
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
          ticket.id === ticketId
            ? { ...ticket, ...payload, updatedAt: new Date().toISOString() }
            : ticket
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
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    },
  });

  const duplicateTicketMutation = useMutation({
    mutationFn: ({ ticketId }: { ticketId: string }) =>
      duplicateTicketRequest({ projectId, ticketId }),
    onError: (error) => setMutationError(getDisplayError(error)),
    onSuccess: (ticket) => {
      queryClient.setQueryData<Ticket[]>(queryKey, (currentTickets = []) =>
        upsertTicket(currentTickets, ticket)
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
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
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    },
  });

  const updateProjectMutation = useMutation({
    mutationFn: ({
      name,
      projectId: nextProjectId,
    }: {
      name: string;
      projectId: string;
    }) =>
      updateProjectRequest({
        projectId: nextProjectId,
        payload: { name },
      }),
    onSuccess: (updatedProject) => {
      queryClient.setQueryData<Project[]>(projectsQueryKey, (current = []) =>
        current.map((item) =>
          item.id === updatedProject.id ? updatedProject : item
        )
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    },
  });

  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);
  const filteredTickets = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return tickets.filter((ticket) => {
      const matchesSearch =
        !normalizedSearch ||
        ticket.title.toLowerCase().includes(normalizedSearch);
      const matchesPriority =
        priorityFilter === "all" || ticket.priority === priorityFilter;
      const matchesAssignee =
        assigneeFilter === "all" ||
        (assigneeFilter === "unassigned" && !ticket.assigneeId) ||
        ticket.assigneeId === assigneeFilter;

      return matchesSearch && matchesPriority && matchesAssignee;
    });
  }, [assigneeFilter, priorityFilter, search, tickets]);
  const ticketsByStatus = useMemo(
    () => groupTicketsByStatus(filteredTickets),
    [filteredTickets]
  );
  const selectedTicket = useMemo(
    () => tickets.find((ticket) => ticket.id === selectedTicketId) ?? null,
    [selectedTicketId, tickets]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditingElement(event.target)) {
        return;
      }

      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setAddingStatus("todo");
      }

      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }

      if (event.key === "?") {
        event.preventDefault();
        setIsShortcutsOpen(true);
      }

      if (event.key === "Escape") {
        setAddingStatus(null);
        setSelectedTicketId(null);
        setIsShortcutsOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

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

  const handleCreateTicket = useCallback(
    (status: TicketStatus, title: string) => {
      createTicketMutation.mutate({ status, title });
    },
    [createTicketMutation]
  );

  const handleMenuAction = (ticket: Ticket, action: TicketMenuAction) => {
    if (action === "edit") {
      setSelectedTicketId(ticket.id);
      return;
    }

    if (action === "duplicate") {
      duplicateTicketMutation.mutate({ ticketId: ticket.id });
      return;
    }

    deleteTicketMutation.mutate({ ticketId: ticket.id });
  };

  const saveProjectName = () => {
    const name = projectNameDraft.trim();

    setIsProjectNameEditing(false);

    if (!project || !isProjectOwner || !name || name === project.name) {
      setProjectNameDraft(project?.name ?? "");
      return;
    }

    updateProjectMutation.mutate({ projectId: project.id, name });
  };

  return (
    <main className="min-h-screen bg-bg-primary px-4 py-6 text-text-primary sm:px-6 lg:px-8">
      <CommandPalette onCreateTicket={() => setAddingStatus("todo")} />
      <section className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-7xl flex-col gap-5">
        <header className="flex flex-col gap-4 border-b border-border-subtle pb-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <p className="text-section-header uppercase text-accent">
                Project Board
              </p>
              {isProjectNameEditing && isProjectOwner ? (
                <input
                  autoFocus
                  className="mt-3 w-full max-w-xl border-0 bg-transparent p-0 text-5xl font-semibold leading-tight text-text-primary focus:shadow-none"
                  onBlur={saveProjectName}
                  onChange={(event) => setProjectNameDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      saveProjectName();
                    }

                    if (event.key === "Escape") {
                      setProjectNameDraft(project?.name ?? "");
                      setIsProjectNameEditing(false);
                    }
                  }}
                  value={projectNameDraft}
                />
              ) : (
                <button
                  className={`mt-3 block max-w-full truncate text-left text-5xl font-semibold leading-tight text-text-primary ${
                    isProjectOwner ? "hover:text-accent" : "cursor-default"
                  }`}
                  onClick={() => {
                    if (!isProjectOwner) {
                      return;
                    }

                    setProjectNameDraft(project?.name ?? "");
                    setIsProjectNameEditing(true);
                  }}
                  type="button"
                >
                  {project?.name ?? "Ticket workflow"}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <NotificationsDropdown />
              <button
                className="btn-ghost"
                disabled={!projectId}
                onClick={() => setIsTeamOpen(true)}
                type="button"
              >
                Team
              </button>
              <button
                className="btn-primary"
                disabled={!projectId}
                onClick={() => setAddingStatus("todo")}
                type="button"
              >
                New Ticket <span className="ml-2 text-white/60">N</span>
              </button>
              <AIBreakdownModal
                disabled={!projectId}
                onTicketsCreated={(createdTickets) => {
                  queryClient.setQueryData<Ticket[]>(queryKey, (current = []) =>
                    createdTickets.reduce(
                      (accumulator, nextTicket) =>
                        upsertTicket(accumulator, nextTicket),
                      current
                    )
                  );
                  void queryClient.invalidateQueries({ queryKey });
                  void queryClient.invalidateQueries({
                    queryKey: projectsQueryKey,
                  });
                }}
                projectId={projectId}
              />
              <Link className="btn-ghost" to="/dashboard">
                Dashboard
              </Link>
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-3 md:flex-row">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Search tickets</span>
                <input
                  className="w-full"
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search tickets..."
                  ref={searchInputRef}
                  value={search}
                />
              </label>
              <select
                className="md:w-48"
                onChange={(event) => setAssigneeFilter(event.target.value)}
                value={assigneeFilter}
              >
                <option value="all">All assignees</option>
                <option value="unassigned">Unassigned</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
              <select
                className="md:w-44"
                onChange={(event) =>
                  setPriorityFilter(
                    event.target.value as TicketPriority | "all"
                  )
                }
                value={priorityFilter}
              >
                {priorityFilterOptions.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority === "all"
                      ? "All priorities"
                      : priorityLabels[priority]}
                  </option>
                ))}
              </select>
            </div>
            <div className="inline-flex rounded-button border border-surface-border bg-surface p-1">
              {(["board", "list"] as ViewMode[]).map((mode) => (
                <button
                  className={`rounded-button px-3 py-1.5 text-button ${
                    viewMode === mode
                      ? "bg-elevated text-text-primary"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  type="button"
                >
                  {mode === "board" ? "Board view" : "List view"}
                </button>
              ))}
            </div>
          </div>
        </header>

        {ticketsQuery.isLoading || projectsQuery.isLoading ? (
          <div className="card p-6 text-text-muted">Loading board...</div>
        ) : null}

        {ticketsQuery.isError ? (
          <div className="rounded-card border border-red-500/40 bg-red-500/10 p-6 text-red-100">
            {getDisplayError(ticketsQuery.error)}
          </div>
        ) : null}

        {mutationError ? (
          <div className="rounded-card border border-amber-500/40 bg-amber-500/10 p-4 text-body text-amber-100">
            {mutationError}
          </div>
        ) : null}

        {!ticketsQuery.isLoading && !ticketsQuery.isError ? (
          filteredTickets.length === 0 && search.trim() ? (
            <div className="card p-8 text-center text-body text-[#6b6b6b]">
              No results for {search.trim()}
            </div>
          ) : viewMode === "board" ? (
            <DndContext
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
              onDragStart={handleDragStart}
              sensors={sensors}
            >
              <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
                <div className="flex min-w-max gap-4 lg:grid lg:min-w-0 lg:grid-cols-4">
                  {boardColumns.map((column) => (
                    <BoardColumnView
                      activeTicketId={activeTicketId}
                      addError={createError}
                      addingStatus={addingStatus}
                      column={column}
                      isCreating={createTicketMutation.isPending}
                      key={column.status}
                      onCancelAdd={() => {
                        setAddingStatus(null);
                        setCreateError(null);
                      }}
                      onCreateTicket={handleCreateTicket}
                      onMenuAction={handleMenuAction}
                      onOpenTicket={handleOpenTicket}
                      onStartAdd={(status) => {
                        setCreateError(null);
                        setAddingStatus(status);
                      }}
                      tickets={ticketsByStatus[column.status]}
                    />
                  ))}
                </div>
              </div>
            </DndContext>
          ) : (
            <TicketListView
              onOpenTicket={handleOpenTicket}
              tickets={filteredTickets}
            />
          )
        ) : null}

        {projectId ? <ProjectChatPanel projectId={projectId} /> : null}

        <footer className="mt-auto text-[11px] text-[#3a3a3a]">
          Press ? for shortcuts
        </footer>
      </section>

      {selectedTicket ? (
        <TicketDetailPanel
          isSaving={
            updateTicketMutation.isPending &&
            updateTicketMutation.variables?.ticketId === selectedTicket.id
          }
          key={selectedTicket.id}
          onClose={() => setSelectedTicketId(null)}
          onSave={(ticketId, payload) =>
            updateTicketMutation.mutate({ ticketId, payload })
          }
          ticket={selectedTicket}
          users={users}
        />
      ) : null}

      {isShortcutsOpen ? (
        <ShortcutsModal onClose={() => setIsShortcutsOpen(false)} />
      ) : null}

      {isTeamOpen && projectId ? (
        <ProjectTeamModal
          isOwner={isProjectOwner}
          onClose={() => setIsTeamOpen(false)}
          projectId={projectId}
        />
      ) : null}
    </main>
  );
}
