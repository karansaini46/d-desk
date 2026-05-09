import axios, {
  AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from "axios";
import { disconnectSocket, setSocketAuthToken } from "@/lib/socket";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
};

export type AuthResponse = {
  user: AuthUser;
  tokens: {
    accessToken: string;
  };
};

export type ApiErrorDetails = {
  errorCode?: string;
};

export type ApiErrorResponse = {
  error?: unknown;
  fields?: Record<string, string[]>;
  details?: ApiErrorDetails;
  code?: number;
};

type LoginPayload = {
  email: string;
  password: string;
};

type RegisterPayload = LoginPayload & {
  name: string;
};

export type Project = {
  id: string;
  name: string;
  description: string | null;
  ticketCount: number;
  statusCounts: {
    todo: number;
    inProgress: number;
    done: number;
    cancelled: number;
  };
  progress: number;
  currentUserRole: "owner" | "member";
  lastActivityAt: string;
  updatedAt: string;
};

export type CreateProjectPayload = {
  name: string;
  description?: string;
};

export type UpdateProjectPayload = Partial<{
  name: string;
  description: string | null;
}>;

export type DashboardStats = {
  totalProjects: number;
  totalTickets: number;
  completedThisWeek: number;
  inProgress: number;
};

export type TicketStatus = "todo" | "in-progress" | "done" | "cancelled";

export type TicketPriority = "low" | "medium" | "high" | "urgent";

export type TicketActivity = {
  id: string;
  message: string;
  createdAt: string;
};

export type Ticket = {
  id: string;
  ticketNumber: number;
  ticketKey: string;
  title: string;
  description: string | null;
  acceptanceCriteria: string[];
  completedAcceptanceCriteria: string[];
  labels: string[];
  dueDate: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  projectId: string;
  projectName?: string;
  assigneeId: string | null;
  assignee: AuthUser | null;
  activities: TicketActivity[];
  createdAt: string;
  updatedAt: string;
};

export type UpdateTicketPayload = Partial<{
  title: string;
  description: string | null;
  acceptanceCriteria: string[];
  completedAcceptanceCriteria: string[];
  labels: string[];
  dueDate: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
}>;

export type CreateTicketPayload = {
  title: string;
  description?: string | null;
  acceptanceCriteria?: string[];
  completedAcceptanceCriteria?: string[];
  labels?: string[];
  dueDate?: string | null;
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeId?: string | null;
};

export type TaskBreakdownItem = {
  title: string;
  description: string;
  priority: TicketPriority;
  acceptanceCriteria: string[];
};

export type CreateTicketsBulkPayload = {
  title: string;
  description: string;
  priority: TicketPriority;
  acceptanceCriteria: string[];
};

export type Notification = {
  id: string;
  action: string;
  projectName: string;
  projectId: string | null;
  ticketId: string | null;
  readAt: string | null;
  createdAt: string;
};

export type ProjectTeamMember = {
  id: string;
  user: AuthUser;
  createdAt: string;
};

export type ProjectInvitation = {
  id: string;
  email: string;
  invitedBy: AuthUser;
  expiresAt: string;
  createdAt: string;
};

export type ProjectTeam = {
  owner: AuthUser;
  members: ProjectTeamMember[];
  invitations: ProjectInvitation[];
};

export type CreateInvitationResponse = {
  invitation: ProjectInvitation;
  inviteUrl: string;
};

export type ProjectChatMessage = {
  id: string;
  projectId: string;
  message: string;
  author: AuthUser;
  createdAt: string;
};

type RetryableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

export class ApiError extends Error {
  fields?: Record<string, string[]>;
  details?: ApiErrorDetails;
  statusCode?: number;

  constructor(
    message: string,
    options?: {
      fields?: Record<string, string[]>;
      details?: ApiErrorDetails;
      statusCode?: number;
    }
  ) {
    super(message);
    this.name = "ApiError";
    this.fields = options?.fields;
    this.details = options?.details;
    this.statusCode = options?.statusCode;
  }
}

type ApiEnvironment = {
  PROD?: boolean;
  VITE_API_URL?: string;
};

export function resolveApiBaseUrl(
  env: ApiEnvironment = import.meta.env
): string | undefined {
  const configuredApiUrl = env.VITE_API_URL?.trim();

  if (configuredApiUrl) {
    return configuredApiUrl;
  }

  return env.PROD ? "/api" : undefined;
}

export const api: AxiosInstance = axios.create({
  baseURL: resolveApiBaseUrl(),
  withCredentials: true,
});

let accessToken: string | null = null;
let refreshPromise: Promise<AuthResponse> | null = null;

export function setApiAccessToken(token: string | null): void {
  accessToken = token;

  if (token) {
    setSocketAuthToken(token);
  } else {
    disconnectSocket();
  }
}

function shouldSkipAuthRefresh(url: string | undefined): boolean {
  return (
    url === "/auth/login" ||
    url === "/auth/register" ||
    url === "/auth/refresh" ||
    url === "/auth/logout"
  );
}

function getApiError(error: unknown, fallback: string): ApiError {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const response = error.response?.data;
    const message =
      typeof response?.error === "string" ? response.error : fallback;

    return new ApiError(message, {
      fields: response?.fields,
      details: response?.details,
      statusCode: response?.code,
    });
  }

  return new ApiError(fallback);
}

async function refreshAccessToken(): Promise<AuthResponse> {
  if (!refreshPromise) {
    refreshPromise = api
      .post<AuthResponse>("/auth/refresh")
      .then((response) => {
        setApiAccessToken(response.data.tokens.accessToken);
        return response.data;
      })
      .catch((error) => {
        setApiAccessToken(null);
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

async function requestAuthResponse<TPayload>(
  path: string,
  payload: TPayload,
  fallbackError: string
): Promise<AuthResponse> {
  try {
    const response = await api.post<AuthResponse>(path, payload);
    return response.data;
  } catch (error) {
    throw getApiError(error, fallbackError);
  }
}

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;

    if (
      error.response?.status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      shouldSkipAuthRefresh(originalRequest.url)
    ) {
      throw error;
    }

    originalRequest._retry = true;

    try {
      const authResponse = await refreshAccessToken();
      originalRequest.headers.Authorization = `Bearer ${authResponse.tokens.accessToken}`;

      return api(originalRequest);
    } catch (refreshError) {
      throw refreshError;
    }
  }
);

export function loginRequest(payload: LoginPayload): Promise<AuthResponse> {
  return requestAuthResponse("/auth/login", payload, "Unable to log in.");
}

export function registerRequest(
  payload: RegisterPayload
): Promise<AuthResponse> {
  return requestAuthResponse("/auth/register", payload, "Unable to register.");
}

export async function refreshRequest(): Promise<AuthResponse> {
  try {
    return await refreshAccessToken();
  } catch (error) {
    throw getApiError(error, "Unable to refresh session.");
  }
}

export async function logoutRequest(): Promise<void> {
  try {
    await api.post("/auth/logout");
  } catch (error) {
    throw getApiError(error, "Unable to log out.");
  }
}

export async function listProjectsRequest(): Promise<Project[]> {
  try {
    const response = await api.get<{ projects: Project[] }>("/projects");
    return response.data.projects;
  } catch (error) {
    throw getApiError(error, "Unable to load projects.");
  }
}

export async function getProjectsDashboardRequest(): Promise<{
  projects: Project[];
  stats: DashboardStats;
}> {
  try {
    const response = await api.get<{
      projects: Project[];
      stats: DashboardStats;
    }>("/projects/dashboard");
    return response.data;
  } catch (error) {
    throw getApiError(error, "Unable to load dashboard.");
  }
}

export async function createProjectRequest(
  payload: CreateProjectPayload
): Promise<Project> {
  try {
    const response = await api.post<{ project: Project }>("/projects", payload);
    return response.data.project;
  } catch (error) {
    throw getApiError(error, "Unable to create project.");
  }
}

export async function updateProjectRequest({
  projectId,
  payload,
}: {
  projectId: string;
  payload: UpdateProjectPayload;
}): Promise<Project> {
  try {
    const response = await api.patch<{ project: Project }>(
      `/projects/${projectId}`,
      payload
    );
    return response.data.project;
  } catch (error) {
    throw getApiError(error, "Unable to update project.");
  }
}

export async function getProjectTeamRequest(
  projectId: string
): Promise<ProjectTeam> {
  try {
    const response = await api.get<ProjectTeam>(`/projects/${projectId}/team`);
    return response.data;
  } catch (error) {
    throw getApiError(error, "Unable to load project team.");
  }
}

export async function createProjectInvitationRequest({
  email,
  projectId,
}: {
  email: string;
  projectId: string;
}): Promise<CreateInvitationResponse> {
  try {
    const response = await api.post<CreateInvitationResponse>(
      `/projects/${projectId}/team/invitations`,
      { email }
    );
    return response.data;
  } catch (error) {
    throw getApiError(error, "Unable to create invitation.");
  }
}

export async function cancelProjectInvitationRequest({
  invitationId,
  projectId,
}: {
  invitationId: string;
  projectId: string;
}): Promise<void> {
  try {
    await api.delete(`/projects/${projectId}/team/invitations/${invitationId}`);
  } catch (error) {
    throw getApiError(error, "Unable to cancel invitation.");
  }
}

export async function removeProjectMemberRequest({
  memberId,
  projectId,
}: {
  memberId: string;
  projectId: string;
}): Promise<void> {
  try {
    await api.delete(`/projects/${projectId}/team/members/${memberId}`);
  } catch (error) {
    throw getApiError(error, "Unable to remove member.");
  }
}

export async function acceptInviteRequest(token: string): Promise<{
  project: Pick<Project, "id" | "name">;
}> {
  try {
    const response = await api.post<{ project: Pick<Project, "id" | "name"> }>(
      `/invites/${token}/accept`,
      {}
    );
    return response.data;
  } catch (error) {
    throw getApiError(error, "Unable to accept invitation.");
  }
}

export async function listProjectChatMessagesRequest(
  projectId: string
): Promise<ProjectChatMessage[]> {
  try {
    const response = await api.get<{ messages: ProjectChatMessage[] }>(
      `/projects/${projectId}/chat`
    );
    return response.data.messages;
  } catch (error) {
    throw getApiError(error, "Unable to load project chat.");
  }
}

export async function createProjectChatMessageRequest({
  message,
  projectId,
}: {
  message: string;
  projectId: string;
}): Promise<ProjectChatMessage> {
  try {
    const response = await api.post<{ message: ProjectChatMessage }>(
      `/projects/${projectId}/chat`,
      { message }
    );
    return response.data.message;
  } catch (error) {
    throw getApiError(error, "Unable to send message.");
  }
}

export async function listTicketsRequest(projectId: string): Promise<Ticket[]> {
  try {
    const response = await api.get<{ tickets: Ticket[] }>(
      `/projects/${projectId}/tickets`
    );
    return response.data.tickets;
  } catch (error) {
    throw getApiError(error, "Unable to load tickets.");
  }
}

export async function listWorkspaceTicketsRequest(): Promise<Ticket[]> {
  try {
    const response = await api.get<{ tickets: Ticket[] }>("/tickets");
    return response.data.tickets;
  } catch (error) {
    throw getApiError(error, "Unable to load tickets.");
  }
}

export async function createTicketRequest({
  projectId,
  payload,
}: {
  projectId: string;
  payload: CreateTicketPayload;
}): Promise<Ticket> {
  try {
    const response = await api.post<{ ticket: Ticket }>(
      `/projects/${projectId}/tickets`,
      payload
    );
    return response.data.ticket;
  } catch (error) {
    throw getApiError(error, "Unable to create ticket.");
  }
}

export async function createTicketsBulkRequest({
  projectId,
  payload,
}: {
  projectId: string;
  payload: CreateTicketsBulkPayload[];
}): Promise<Ticket[]> {
  try {
    const response = await api.post<{ tickets: Ticket[] }>(
      `/projects/${projectId}/tickets/bulk`,
      payload
    );
    return response.data.tickets;
  } catch (error) {
    throw getApiError(
      error,
      "Some tickets could not be created — please try again."
    );
  }
}

export async function duplicateTicketRequest({
  projectId,
  ticketId,
}: {
  projectId: string;
  ticketId: string;
}): Promise<Ticket> {
  try {
    const response = await api.post<{ ticket: Ticket }>(
      `/projects/${projectId}/tickets/${ticketId}/duplicate`
    );
    return response.data.ticket;
  } catch (error) {
    throw getApiError(error, "Unable to duplicate ticket.");
  }
}

export async function updateTicketRequest({
  projectId,
  ticketId,
  payload,
}: {
  projectId: string;
  ticketId: string;
  payload: UpdateTicketPayload;
}): Promise<Ticket> {
  try {
    const response = await api.patch<{ ticket: Ticket }>(
      `/projects/${projectId}/tickets/${ticketId}`,
      payload
    );
    return response.data.ticket;
  } catch (error) {
    throw getApiError(error, "Unable to update ticket.");
  }
}

export async function deleteTicketRequest({
  projectId,
  ticketId,
}: {
  projectId: string;
  ticketId: string;
}): Promise<void> {
  try {
    await api.delete(`/projects/${projectId}/tickets/${ticketId}`);
  } catch (error) {
    throw getApiError(error, "Unable to delete ticket.");
  }
}

export async function listUsersRequest(): Promise<AuthUser[]> {
  try {
    const response = await api.get<{ users: AuthUser[] }>("/users");
    return response.data.users;
  } catch (error) {
    throw getApiError(error, "Unable to load users.");
  }
}

export async function listNotificationsRequest(): Promise<Notification[]> {
  try {
    const response = await api.get<{ notifications: Notification[] }>(
      "/notifications"
    );
    return response.data.notifications;
  } catch (error) {
    throw getApiError(error, "Unable to load notifications.");
  }
}

export async function markNotificationsReadRequest(): Promise<void> {
  try {
    await api.patch("/notifications/read-all");
  } catch (error) {
    throw getApiError(error, "Unable to update notifications.");
  }
}

export async function breakdownTaskRequest(
  description: string,
  signal?: AbortSignal
): Promise<TaskBreakdownItem[]> {
  try {
    const response = await api.post<TaskBreakdownItem[]>(
      "/ai/breakdown",
      {
        description,
      },
      { signal }
    );
    return response.data;
  } catch (error) {
    throw getApiError(error, "Unable to break down task.");
  }
}
