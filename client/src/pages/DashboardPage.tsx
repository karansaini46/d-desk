import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { CommandPalette } from "@/components/CommandPalette";
import { DashboardStatsBar } from "@/components/DashboardStatsBar";
import { NotificationsDropdown } from "@/components/NotificationsDropdown";
import { ProjectCard } from "@/components/ProjectCard";
import {
  createProjectRequest,
  getProjectsDashboardRequest,
  updateProjectRequest,
  type CreateProjectPayload,
  type DashboardStats,
  type Project,
} from "@/lib/api";

const dashboardQueryKey = ["projects-dashboard"] as const;
const projectsQueryKey = ["projects"] as const;
const emptyStats: DashboardStats = {
  totalProjects: 0,
  totalTickets: 0,
  completedThisWeek: 0,
  inProgress: 0,
};

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(
    () => searchParams.get("newProject") === "1"
  );
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [name, setName] = useState("");

  const resetCreateModal = useCallback(() => {
    setIsCreateModalOpen(false);
    setName("");
    setDescription("");
    setFormError(null);
  }, []);

  const dashboardQuery = useQuery({
    queryKey: dashboardQueryKey,
    queryFn: getProjectsDashboardRequest,
  });
  const projects = useMemo(() => {
    return [...(dashboardQuery.data?.projects ?? [])].sort(
      (left, right) =>
        new Date(right.lastActivityAt).getTime() -
        new Date(left.lastActivityAt).getTime()
    );
  }, [dashboardQuery.data?.projects]);
  const stats = dashboardQuery.data?.stats ?? emptyStats;

  const createProjectMutation = useMutation<
    Project,
    Error,
    CreateProjectPayload,
    { previousDashboard?: { projects: Project[]; stats: DashboardStats } }
  >({
    mutationFn: createProjectRequest,
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: dashboardQueryKey });
      const previousDashboard = queryClient.getQueryData<{
        projects: Project[];
        stats: DashboardStats;
      }>(dashboardQueryKey);
      const optimisticProject: Project = {
        id: `pending-${Date.now()}`,
        name: payload.name,
        description: payload.description?.trim() || null,
        ticketCount: 0,
        statusCounts: {
          todo: 0,
          inProgress: 0,
          done: 0,
          cancelled: 0,
        },
        progress: 0,
        currentUserRole: "owner",
        lastActivityAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      queryClient.setQueryData(dashboardQueryKey, {
        projects: [optimisticProject, ...(previousDashboard?.projects ?? [])],
        stats: {
          ...(previousDashboard?.stats ?? emptyStats),
          totalProjects: (previousDashboard?.stats.totalProjects ?? 0) + 1,
        },
      });

      return { previousDashboard };
    },
    onError: (error, payload, context) => {
      if (context?.previousDashboard) {
        queryClient.setQueryData(dashboardQueryKey, context.previousDashboard);
      }

      setIsCreateModalOpen(true);
      setName(payload.name);
      setDescription(payload.description ?? "");
      setFormError(getErrorMessage(error, "Unable to create project."));
    },
    onSuccess: resetCreateModal,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    },
  });

  const updateProjectMutation = useMutation({
    mutationFn: ({
      description: nextDescription,
      projectId,
    }: {
      description: string;
      projectId: string;
    }) =>
      updateProjectRequest({
        projectId,
        payload: { description: nextDescription || null },
      }),
    onSuccess: (updatedProject) => {
      queryClient.setQueryData<{
        projects: Project[];
        stats: DashboardStats;
      }>(dashboardQueryKey, (current) =>
        current
          ? {
              ...current,
              projects: current.projects.map((project) =>
                project.id === updatedProject.id ? updatedProject : project
              ),
            }
          : current
      );
      queryClient.setQueryData<Project[]>(projectsQueryKey, (current = []) =>
        current.map((project) =>
          project.id === updatedProject.id ? updatedProject : project
        )
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
    },
  });

  const trimmedName = name.trim();
  const canSubmit = trimmedName.length > 0 && !createProjectMutation.isPending;

  const closeCreateModal = useCallback(() => {
    if (createProjectMutation.isPending) {
      return;
    }

    resetCreateModal();
  }, [createProjectMutation.isPending, resetCreateModal]);

  useEffect(() => {
    if (!isCreateModalOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCreateModal();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeCreateModal, isCreateModalOpen]);

  const handleCreateProject = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!trimmedName) {
      setFormError("Project name is required.");
      return;
    }

    const payload = {
      name: trimmedName,
      description: description.trim() || undefined,
    };

    resetCreateModal();
    createProjectMutation.mutate(payload);
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
    queryClient.clear();
    navigate("/login", { replace: true });
  };

  return (
    <main className="min-h-screen bg-bg-primary px-5 py-8 text-text-primary">
      <CommandPalette onCreateProject={() => setIsCreateModalOpen(true)} />
      <section className="mx-auto flex max-w-7xl flex-col gap-8">
        <header className="flex flex-col gap-5 border-b border-border-subtle pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-section-header uppercase text-accent">
              Projects
            </p>
            <h1 className="mt-3 text-5xl font-semibold leading-tight text-text-primary">
              Dashboard
            </h1>
            <p className="mt-3 max-w-2xl text-body leading-6 text-text-muted">
              {user?.name ? `${user.name}'s workspace` : "Your workspace"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <NotificationsDropdown />
            <button
              className="btn-primary"
              onClick={() => setIsCreateModalOpen(true)}
              type="button"
            >
              New Project
            </button>
            <button
              className="btn-ghost"
              disabled={isLoggingOut}
              onClick={handleLogout}
              type="button"
            >
              {isLoggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </header>

        <DashboardStatsBar stats={stats} />

        {dashboardQuery.isLoading ? (
          <div className="card p-6 text-text-muted">Loading projects...</div>
        ) : null}

        {dashboardQuery.isError ? (
          <div className="rounded-card border border-red-500/40 bg-red-500/10 p-6 text-red-100">
            {getErrorMessage(dashboardQuery.error, "Unable to load projects.")}
          </div>
        ) : null}

        {!dashboardQuery.isLoading && !dashboardQuery.isError ? (
          projects.length === 0 ? (
            <div className="flex min-h-[24rem] flex-col items-center justify-center text-center">
              <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-card border border-[#1f1f1f] bg-[#1f1f1f] text-3xl text-text-secondary">
                +
              </div>
              <h2 className="text-page-title font-medium text-text-primary">
                No projects yet. Create your first one.
              </h2>
              <button
                className="btn-primary mt-5"
                onClick={() => setIsCreateModalOpen(true)}
                type="button"
              >
                New Project
              </button>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {projects.map((project) => (
                <ProjectCard
                  isSaving={
                    updateProjectMutation.isPending &&
                    updateProjectMutation.variables?.projectId === project.id
                  }
                  key={project.id}
                  onOpen={(projectId) =>
                    navigate(`/projects/${projectId}/board`)
                  }
                  onSaveDescription={(projectId, nextDescription) =>
                    updateProjectMutation.mutate({
                      projectId,
                      description: nextDescription,
                    })
                  }
                  project={project}
                />
              ))}
            </div>
          )
        ) : null}
      </section>

      {isCreateModalOpen ? (
        <div className="modal-overlay">
          <div className="modal-content p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-page-title font-medium text-text-primary">
                  New Project
                </h2>
                <p className="mt-2 text-body leading-6 text-text-secondary">
                  Add a workspace for related tickets.
                </p>
              </div>
              <button
                aria-label="Close create project modal"
                className="btn-ghost"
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
              <label className="flex flex-col gap-2 text-label uppercase text-text-secondary">
                Project name
                <input
                  autoFocus
                  maxLength={120}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Support Platform"
                  value={name}
                />
              </label>

              <label className="flex flex-col gap-2 text-label uppercase text-text-secondary">
                Description
                <textarea
                  className="min-h-28 resize-y"
                  maxLength={500}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Optional project summary"
                  value={description}
                />
              </label>

              {formError ? (
                <p className="rounded-button border border-red-500/40 bg-red-500/10 px-3 py-2 text-body text-red-100">
                  {formError}
                </p>
              ) : null}

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  className="btn-ghost"
                  disabled={createProjectMutation.isPending}
                  onClick={closeCreateModal}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="btn-primary"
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
