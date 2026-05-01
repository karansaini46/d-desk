import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import {
  createProjectRequest,
  listProjectsRequest,
  listTicketsRequest,
  updateTicketRequest,
  type CreateProjectPayload,
  type Project,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
  type UpdateTicketPayload,
} from "@/lib/api";

const projectsQueryKey = ["projects"] as const;
const statuses: TicketStatus[] = ["todo", "in-progress", "done"];
const priorities: TicketPriority[] = ["low", "medium", "high"];

type TicketDraft = {
  title: string;
  description: string;
  acceptanceCriteriaText: string;
  status: TicketStatus;
  priority: TicketPriority;
};

function getTicketsQueryKey(projectId: string) {
  return ["tickets", projectId] as const;
}

function label(value: string): string {
  return value === "in-progress"
    ? "In progress"
    : value.charAt(0).toUpperCase() + value.slice(1);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function getDraft(ticket: Ticket): TicketDraft {
  return {
    title: ticket.title,
    description: ticket.description ?? "",
    acceptanceCriteriaText: ticket.acceptanceCriteria.join("\n"),
    status: ticket.status,
    priority: ticket.priority,
  };
}

function normalizeDraft(draft: TicketDraft): TicketDraft {
  return {
    ...draft,
    title: draft.title.trim(),
    description: draft.description.trim(),
    acceptanceCriteriaText: draft.acceptanceCriteriaText.trim(),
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

function getPatch(draft: TicketDraft, ticket: Ticket): UpdateTicketPayload {
  const normalized = normalizeDraft(draft);
  const description = normalized.description || null;
  const acceptanceCriteria = getAcceptanceCriteriaFromText(
    normalized.acceptanceCriteriaText
  );
  const patch: UpdateTicketPayload = {};

  if (normalized.title && normalized.title !== ticket.title) {
    patch.title = normalized.title;
  }

  if (description !== ticket.description) {
    patch.description = description;
  }

  if (!areStringArraysEqual(acceptanceCriteria, ticket.acceptanceCriteria)) {
    patch.acceptanceCriteria = acceptanceCriteria;
  }

  if (normalized.status !== ticket.status) {
    patch.status = normalized.status;
  }

  if (normalized.priority !== ticket.priority) {
    patch.priority = normalized.priority;
  }

  return patch;
}

function hasChanges(patch: UpdateTicketPayload): boolean {
  return Object.keys(patch).length > 0;
}

function TicketPanel({
  isSaving,
  projectName,
  saveError,
  ticket,
  onClose,
  onSave,
}: {
  isSaving: boolean;
  projectName: string;
  saveError: string | null;
  ticket: Ticket;
  onClose: () => void;
  onSave: (ticket: Ticket, payload: UpdateTicketPayload) => void;
}) {
  const [draft, setDraft] = useState<TicketDraft>(() => getDraft(ticket));
  const [validationError, setValidationError] = useState<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof window.setTimeout> | null>(
    null
  );
  const patch = getPatch(draft, ticket);
  const isDirty = hasChanges(patch);

  const requestClose = () => {
    if (isDirty || isSaving || saveTimerRef.current) {
      const confirmed = window.confirm(
        "You have unsaved changes. Close this ticket?"
      );

      if (!confirmed) {
        return;
      }
    }

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    onClose();
  };

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const scheduleSave = (nextDraft: TicketDraft) => {
    const nextPatch = getPatch(nextDraft, ticket);

    if (!hasChanges(nextPatch)) {
      return;
    }

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      onSave(ticket, nextPatch);
    }, 500);
  };

  const handleBlur = () => {
    const nextDraft = normalizeDraft(draft);

    if (!nextDraft.title) {
      setValidationError("Title is required.");
      return;
    }

    setValidationError(null);
    setDraft(nextDraft);
    scheduleSave(nextDraft);
  };

  return (
    <aside
      aria-labelledby="ticket-detail-title"
      aria-modal="true"
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-slate-800 bg-slate-950 text-slate-50 shadow-2xl shadow-slate-950 sm:w-[32rem]"
      role="dialog"
    >
      <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-teal-300">
            {projectName}
          </p>
          <h2 className="mt-2 text-xl font-semibold" id="ticket-detail-title">
            Ticket details
          </h2>
        </div>
        <button
          aria-label="Close ticket details"
          className="rounded-md border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:border-teal-300 hover:text-teal-200"
          onClick={requestClose}
          type="button"
        >
          Close
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5">
        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
            Title
            <input
              className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-base font-semibold text-white outline-none transition focus:border-teal-300"
              maxLength={160}
              onBlur={handleBlur}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
              value={draft.title}
            />
          </label>

          <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
            Description
            <textarea
              className="min-h-36 resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm leading-6 text-white outline-none transition focus:border-teal-300"
              maxLength={1200}
              onBlur={handleBlur}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              value={draft.description}
            />
          </label>

          <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
            Acceptance criteria
            <textarea
              className="min-h-32 resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-teal-300"
              maxLength={1200}
              onBlur={handleBlur}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  acceptanceCriteriaText: event.target.value,
                }))
              }
              placeholder="One criterion per line"
              value={draft.acceptanceCriteriaText}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
              Status
              <select
                className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-teal-300"
                onBlur={handleBlur}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    status: event.target.value as TicketStatus,
                  }))
                }
                value={draft.status}
              >
                {statuses.map((status) => (
                  <option key={status} value={status}>
                    {label(status)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
              Priority
              <select
                className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-teal-300"
                onBlur={handleBlur}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    priority: event.target.value as TicketPriority,
                  }))
                }
                value={draft.priority}
              >
                {priorities.map((priority) => (
                  <option key={priority} value={priority}>
                    {label(priority)}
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

          {saveError ? (
            <p className="rounded-md border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">
              {saveError}
            </p>
          ) : null}

          <dl className="grid gap-4 rounded-lg border border-slate-800 bg-slate-900 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Ticket ID</dt>
              <dd className="mt-1 break-all font-medium text-slate-200">
                {ticket.id}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Project ID</dt>
              <dd className="mt-1 break-all font-medium text-slate-200">
                {ticket.projectId}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Assignee</dt>
              <dd className="mt-1 font-medium text-slate-200">
                {ticket.assignee?.name ?? "Unassigned"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Assignee email</dt>
              <dd className="mt-1 break-words font-medium text-slate-200">
                {ticket.assignee?.email ?? "None"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Created</dt>
              <dd className="mt-1 font-medium text-slate-200">
                {formatTimestamp(ticket.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Updated</dt>
              <dd className="mt-1 font-medium text-slate-200">
                {formatTimestamp(ticket.updatedAt)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="border-t border-slate-800 px-5 py-3 text-sm text-slate-400">
        {isSaving
          ? "Saving..."
          : isDirty
            ? "Unsaved changes"
            : "All changes saved"}
      </div>
    </aside>
  );
}

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [ticketSaveError, setTicketSaveError] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjectsRequest,
  });
  const projects = useMemo(
    () => projectsQuery.data ?? [],
    [projectsQuery.data]
  );
  const activeProjectId =
    selectedProjectId &&
    projects.some((project) => project.id === selectedProjectId)
      ? selectedProjectId
      : projects[0]?.id;
  const selectedProject =
    projects.find((project) => project.id === activeProjectId) ?? null;
  const ticketsQueryKey = selectedProject
    ? getTicketsQueryKey(selectedProject.id)
    : ["tickets", "none"];

  const ticketsQuery = useQuery({
    queryKey: ticketsQueryKey,
    queryFn: () => listTicketsRequest(selectedProject?.id ?? ""),
    enabled: Boolean(selectedProject),
  });

  const createProjectMutation = useMutation({
    mutationFn: createProjectRequest,
    onMutate: async (payload: CreateProjectPayload) => {
      await queryClient.cancelQueries({ queryKey: projectsQueryKey });
      const previousProjects =
        queryClient.getQueryData<Project[]>(projectsQueryKey) ?? [];
      const optimisticProject: Project = {
        id: `pending-${Date.now()}`,
        name: payload.name,
        description: payload.description?.trim() || null,
        ticketCount: 0,
        updatedAt: new Date().toISOString(),
      };

      queryClient.setQueryData<Project[]>(projectsQueryKey, [
        optimisticProject,
        ...previousProjects,
      ]);

      return { optimisticId: optimisticProject.id, previousProjects };
    },
    onError: (error, _payload, context) => {
      if (context?.previousProjects) {
        queryClient.setQueryData(projectsQueryKey, context.previousProjects);
      }

      setFormError(getErrorMessage(error, "Unable to create project."));
    },
    onSuccess: (project, _payload, context) => {
      queryClient.setQueryData<Project[]>(projectsQueryKey, (current = []) =>
        current.map((item) =>
          item.id === context?.optimisticId ? project : item
        )
      );
      setSelectedProjectId(project.id);
      closeCreateModal();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    },
  });

  const updateTicketMutation = useMutation<
    Ticket,
    Error,
    { payload: UpdateTicketPayload; projectId: string; ticketId: string },
    { previousTickets?: Ticket[] }
  >({
    mutationFn: updateTicketRequest,
    onMutate: async ({ payload, projectId, ticketId }) => {
      const queryKey = getTicketsQueryKey(projectId);

      setTicketSaveError(null);
      await queryClient.cancelQueries({ queryKey });
      const previousTickets = queryClient.getQueryData<Ticket[]>(queryKey);

      queryClient.setQueryData<Ticket[]>(queryKey, (current = []) =>
        current.map((ticket) =>
          ticket.id === ticketId
            ? { ...ticket, ...payload, updatedAt: new Date().toISOString() }
            : ticket
        )
      );

      return { previousTickets };
    },
    onError: (error, variables, context) => {
      if (context?.previousTickets) {
        queryClient.setQueryData(
          getTicketsQueryKey(variables.projectId),
          context.previousTickets
        );
      }

      setTicketSaveError(getErrorMessage(error, "Unable to update ticket."));
    },
    onSuccess: (updatedTicket, variables) => {
      queryClient.setQueryData<Ticket[]>(
        getTicketsQueryKey(variables.projectId),
        (current = []) =>
          current.map((ticket) =>
            ticket.id === updatedTicket.id ? updatedTicket : ticket
          )
      );
    },
    onSettled: (_data, _error, variables) => {
      void queryClient.invalidateQueries({
        queryKey: getTicketsQueryKey(variables.projectId),
      });
    },
  });

  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);
  const selectedTicket =
    tickets.find((ticket) => ticket.id === selectedTicketId) ?? null;
  const groupedTickets = useMemo(
    () =>
      statuses.map((status) => ({
        status,
        tickets: tickets.filter((ticket) => ticket.status === status),
      })),
    [tickets]
  );
  const trimmedName = name.trim();
  const canSubmit = trimmedName.length > 0 && !createProjectMutation.isPending;
  const projectCountLabel =
    projects.length === 1 ? "1 project" : `${projects.length} projects`;

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
    queryClient.clear();
    navigate("/login", { replace: true });
  };

  const closeCreateModal = () => {
    if (createProjectMutation.isPending) {
      return;
    }

    setIsCreateModalOpen(false);
    setName("");
    setDescription("");
    setFormError(null);
  };

  const handleCreateProject = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!trimmedName) {
      setFormError("Project name is required.");
      return;
    }

    setFormError(null);
    createProjectMutation.mutate({
      name: trimmedName,
      description: description.trim() || undefined,
    });
  };

  const handleSelectProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    setSelectedTicketId(null);
    setTicketSaveError(null);
  };

  const handleSaveTicket = (ticket: Ticket, payload: UpdateTicketPayload) => {
    updateTicketMutation.mutate({
      projectId: ticket.projectId,
      ticketId: ticket.id,
      payload,
    });
  };

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-8 text-slate-50">
      <section className="mx-auto flex max-w-7xl flex-col gap-8">
        <header className="flex flex-col gap-5 border-b border-slate-800 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-teal-300">
              Projects
            </p>
            <h1 className="mt-3 text-4xl font-bold leading-tight sm:text-5xl">
              Dashboard
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
              {user?.name ? `${user.name}'s workspace` : "Your workspace"} has{" "}
              {projectCountLabel}.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              className="rounded-md bg-teal-400 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-70"
              onClick={() => setIsCreateModalOpen(true)}
              type="button"
            >
              Create project
            </button>
            <button
              className="rounded-md border border-slate-700 px-4 py-2.5 font-medium text-slate-100 transition hover:border-teal-300 hover:text-teal-200 disabled:cursor-not-allowed disabled:opacity-70"
              disabled={isLoggingOut}
              onClick={handleLogout}
              type="button"
            >
              {isLoggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </header>

        {projectsQuery.isLoading ? (
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-6 text-slate-300">
            Loading projects...
          </div>
        ) : projectsQuery.isError ? (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 p-6 text-red-100">
            {getErrorMessage(projectsQuery.error, "Unable to load projects.")}
          </div>
        ) : projects.length === 0 ? (
          <div className="flex min-h-[20rem] flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-900/60 p-8 text-center">
            <h2 className="text-2xl font-semibold text-white">
              No projects yet
            </h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-slate-400">
              Create your first project to start organizing tickets.
            </p>
            <button
              className="mt-6 rounded-md bg-teal-400 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-teal-300"
              onClick={() => setIsCreateModalOpen(true)}
              type="button"
            >
              Create project
            </button>
          </div>
        ) : (
          <div className="grid gap-6 xl:grid-cols-[20rem_1fr]">
            <aside className="flex flex-col gap-3">
              {projects.map((project) => {
                const selected = project.id === selectedProject?.id;

                return (
                  <button
                    className={`rounded-lg border p-4 text-left transition ${
                      selected
                        ? "border-teal-300 bg-teal-300/10"
                        : "border-slate-800 bg-slate-900 hover:border-slate-600"
                    }`}
                    key={project.id}
                    onClick={() => handleSelectProject(project.id)}
                    type="button"
                  >
                    <span className="block break-words text-lg font-semibold text-white">
                      {project.name}
                    </span>
                    <span className="mt-2 block line-clamp-2 min-h-10 text-sm leading-5 text-slate-400">
                      {project.description || "No description added."}
                    </span>
                    <span className="mt-4 flex items-center justify-between gap-3 border-t border-slate-800 pt-3 text-sm">
                      <span className="font-medium text-teal-200">
                        {project.ticketCount}{" "}
                        {project.ticketCount === 1 ? "ticket" : "tickets"}
                      </span>
                      <span className="text-slate-500">
                        {formatDate(project.updatedAt)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </aside>

            <section className="min-w-0">
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-2xl font-semibold text-white">
                    {selectedProject?.name}
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {tickets.length}{" "}
                    {tickets.length === 1 ? "ticket" : "tickets"}
                  </p>
                </div>
              </div>

              {ticketsQuery.isLoading ? (
                <div className="rounded-lg border border-slate-800 bg-slate-900 p-6 text-slate-300">
                  Loading tickets...
                </div>
              ) : ticketsQuery.isError ? (
                <div className="rounded-lg border border-red-500/40 bg-red-950/40 p-6 text-red-100">
                  {getErrorMessage(
                    ticketsQuery.error,
                    "Unable to load tickets."
                  )}
                </div>
              ) : tickets.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-700 bg-slate-900/60 p-8 text-center text-slate-400">
                  No tickets in this project.
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-3">
                  {groupedTickets.map((group) => (
                    <div className="min-w-0" key={group.status}>
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-semibold uppercase tracking-[0.16em] text-slate-400">
                          {label(group.status)}
                        </h3>
                        <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300">
                          {group.tickets.length}
                        </span>
                      </div>
                      <div className="flex flex-col gap-3">
                        {group.tickets.map((ticket) => (
                          <button
                            className="rounded-lg border border-slate-800 bg-slate-900 p-4 text-left transition hover:border-teal-300 focus:border-teal-300 focus:outline-none"
                            key={ticket.id}
                            onClick={() => {
                              setSelectedTicketId(ticket.id);
                              setTicketSaveError(null);
                            }}
                            type="button"
                          >
                            <span className="block break-words text-base font-semibold text-white">
                              {ticket.title}
                            </span>
                            <span className="mt-2 line-clamp-3 min-h-14 text-sm leading-6 text-slate-400">
                              {ticket.description || "No description added."}
                            </span>
                            {ticket.acceptanceCriteria.length > 0 ? (
                              <span className="mt-3 block text-xs font-medium text-teal-200">
                                {ticket.acceptanceCriteria.length} acceptance{" "}
                                {ticket.acceptanceCriteria.length === 1
                                  ? "criterion"
                                  : "criteria"}
                              </span>
                            ) : null}
                            <span className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
                              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-slate-200">
                                {label(ticket.priority)}
                              </span>
                              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-slate-300">
                                {ticket.assignee?.name ?? "Unassigned"}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </section>

      {selectedTicket && selectedProject ? (
        <TicketPanel
          isSaving={
            updateTicketMutation.isPending &&
            updateTicketMutation.variables?.ticketId === selectedTicket.id
          }
          key={selectedTicket.id}
          projectName={selectedProject.name}
          saveError={ticketSaveError}
          ticket={selectedTicket}
          onClose={() => setSelectedTicketId(null)}
          onSave={handleSaveTicket}
        />
      ) : null}

      {isCreateModalOpen ? (
        <div
          aria-labelledby="create-project-title"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-5 py-8"
          role="dialog"
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-800 bg-slate-900 p-6 shadow-2xl shadow-slate-950">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  className="text-2xl font-semibold text-white"
                  id="create-project-title"
                >
                  Create project
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  Add a workspace for related tickets.
                </p>
              </div>
              <button
                aria-label="Close create project modal"
                className="rounded-md border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:border-teal-300 hover:text-teal-200 disabled:cursor-not-allowed disabled:opacity-70"
                disabled={createProjectMutation.isPending}
                onClick={closeCreateModal}
                type="button"
              >
                Close
              </button>
            </div>

            <form
              className="mt-6 flex flex-col gap-4"
              onSubmit={handleCreateProject}
            >
              <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
                Project name
                <input
                  autoFocus
                  className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-600 focus:border-teal-300"
                  maxLength={120}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Support Platform"
                  value={name}
                />
              </label>

              <label className="flex flex-col gap-2 text-sm font-medium text-slate-200">
                Description
                <textarea
                  className="min-h-28 resize-y rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-600 focus:border-teal-300"
                  maxLength={500}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Optional project summary"
                  value={description}
                />
              </label>

              {formError ? (
                <p className="rounded-md border border-red-500/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">
                  {formError}
                </p>
              ) : null}

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  className="rounded-md border border-slate-700 px-4 py-2.5 font-medium text-slate-100 transition hover:border-teal-300 hover:text-teal-200 disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={createProjectMutation.isPending}
                  onClick={closeCreateModal}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-md bg-teal-400 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={!canSubmit}
                  type="submit"
                >
                  {createProjectMutation.isPending
                    ? "Creating..."
                    : "Create project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </main>
  );
}
