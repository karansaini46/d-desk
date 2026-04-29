import { type FormEvent, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import {
  createProjectRequest,
  listProjectsRequest,
  type CreateProjectPayload,
  type Project,
} from "@/lib/api";

const projectsQueryKey = ["projects"] as const;

function formatUpdatedDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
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

  const projectsQuery = useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjectsRequest,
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

      return {
        optimisticId: optimisticProject.id,
        previousProjects,
      };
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
      closeCreateModal();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    },
  });

  const projects = projectsQuery.data ?? [];
  const trimmedName = name.trim();
  const canSubmit = trimmedName.length > 0 && !createProjectMutation.isPending;
  const projectCountLabel = useMemo(() => {
    if (projects.length === 1) {
      return "1 project";
    }

    return `${projects.length} projects`;
  }, [projects.length]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
    queryClient.clear();
    navigate("/login", { replace: true });
  };

  const openCreateModal = () => {
    setName("");
    setDescription("");
    setFormError(null);
    setIsCreateModalOpen(true);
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

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-8 text-slate-50">
      <section className="mx-auto flex max-w-6xl flex-col gap-8">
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
              onClick={openCreateModal}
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
              onClick={openCreateModal}
              type="button"
            >
              Create project
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <article
                className="flex min-h-48 flex-col justify-between rounded-lg border border-slate-800 bg-slate-900 p-5 shadow-lg shadow-slate-950/20"
                key={project.id}
              >
                <div>
                  <h2 className="break-words text-xl font-semibold text-white">
                    {project.name}
                  </h2>
                  <p className="mt-3 line-clamp-3 min-h-16 text-sm leading-6 text-slate-400">
                    {project.description || "No description added."}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-800 pt-4 text-sm">
                  <span className="font-medium text-teal-200">
                    {project.ticketCount}{" "}
                    {project.ticketCount === 1 ? "ticket" : "tickets"}
                  </span>
                  <span className="text-right text-slate-400">
                    Updated {formatUpdatedDate(project.updatedAt)}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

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
