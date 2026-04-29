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

type LoginPayload = {
  email: string;
  password: string;
};

type RegisterPayload = LoginPayload & {
  name: string;
};

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: unknown;
  };

  if (!response.ok) {
    throw new ApiError(
      typeof payload.error === "string" ? payload.error : "Request failed."
    );
  }

  return payload as T;
}

async function postAuth<TPayload>(
  path: string,
  payload: TPayload
): Promise<AuthResponse> {
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(payload),
  });

  return parseJsonResponse<AuthResponse>(response);
}

export function loginRequest(payload: LoginPayload): Promise<AuthResponse> {
  return postAuth("/auth/login", payload);
}

export function registerRequest(
  payload: RegisterPayload
): Promise<AuthResponse> {
  return postAuth("/auth/register", payload);
}
