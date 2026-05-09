import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("@tanstack/react-query");

const mocks = vi.hoisted(() => ({
  createProjectRequest: vi.fn(),
  getProjectsDashboardRequest: vi.fn(),
  logout: vi.fn(),
  navigate: vi.fn(),
  updateProjectRequest: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
  useSearchParams: () => [new URLSearchParams("newProject=1")],
}));

vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({
    logout: mocks.logout,
    user: {
      email: "karan@example.com",
      id: "user-1",
      name: "Karan",
    },
  }),
}));

vi.mock("@/components/CommandPalette", () => ({
  CommandPalette: () => null,
}));

vi.mock("@/components/NotificationsDropdown", () => ({
  NotificationsDropdown: () => null,
}));

vi.mock("@/components/ProjectCard", () => ({
  ProjectCard: () => null,
}));

vi.mock("@/lib/api", () => ({
  createProjectRequest: mocks.createProjectRequest,
  getProjectsDashboardRequest: mocks.getProjectsDashboardRequest,
  updateProjectRequest: mocks.updateProjectRequest,
}));

const { QueryClient, QueryClientProvider } =
  await import("@tanstack/react-query");
const { DashboardPage } = await import("@/pages/DashboardPage");

const emptyStats = {
  completedThisWeek: 0,
  inProgress: 0,
  totalProjects: 0,
  totalTickets: 0,
};

function buildProject(payload: { description?: string; name: string }) {
  return {
    currentUserRole: "owner",
    description: payload.description ?? null,
    id: "project-1",
    lastActivityAt: "2026-05-09T00:00:00.000Z",
    name: payload.name,
    progress: 0,
    statusCounts: {
      cancelled: 0,
      done: 0,
      inProgress: 0,
      todo: 0,
    },
    ticketCount: 0,
    updatedAt: "2026-05-09T00:00:00.000Z",
  };
}

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <DashboardPage />
    </QueryClientProvider>
  );
}

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProjectsDashboardRequest.mockResolvedValue({
      projects: [],
      stats: emptyStats,
    });
    mocks.createProjectRequest.mockImplementation(
      async (payload: { description?: string; name: string }) => {
        await new Promise((resolve) => setTimeout(resolve, 0));

        return buildProject(payload);
      }
    );
  });

  it("closes the create project modal immediately after submit", async () => {
    const user = userEvent.setup();
    let resolveCreate: (
      value: ReturnType<typeof buildProject>
    ) => void = () => {};
    mocks.createProjectRequest.mockImplementation(
      (payload: { description?: string; name: string }) =>
        new Promise((resolve) => {
          resolveCreate = () => resolve(buildProject(payload));
        })
    );

    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "New Project" })
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/project name/i), "Roadmap");
    await user.type(screen.getByLabelText(/description/i), "Launch plan");
    await user.click(screen.getByRole("button", { name: "Create project" }));

    expect(mocks.createProjectRequest).toHaveBeenCalled();
    expect(mocks.createProjectRequest.mock.calls[0][0]).toEqual({
      description: "Launch plan",
      name: "Roadmap",
    });
    await waitFor(() => {
      expect(
        screen.queryByRole("heading", { name: "New Project" })
      ).not.toBeInTheDocument();
    });

    resolveCreate(
      buildProject({ description: "Launch plan", name: "Roadmap" })
    );
  });

  it("reopens the create project modal with the submitted values when create fails", async () => {
    const user = userEvent.setup();
    mocks.createProjectRequest.mockRejectedValue(new Error("Create failed"));

    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "New Project" })
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/project name/i), "Roadmap");
    await user.type(screen.getByLabelText(/description/i), "Launch plan");
    await user.click(screen.getByRole("button", { name: "Create project" }));

    await waitFor(() => {
      expect(screen.getByText("Create failed")).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/project name/i)).toHaveValue("Roadmap");
    expect(screen.getByLabelText(/description/i)).toHaveValue("Launch plan");
  });
});
