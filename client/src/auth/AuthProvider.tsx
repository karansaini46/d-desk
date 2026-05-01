import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AuthContext } from "@/auth/AuthContext";
import {
  loginRequest,
  logoutRequest,
  refreshRequest,
  registerRequest,
  setApiAccessToken,
  type AuthUser,
} from "@/lib/api";
import { disconnectSocket, setSocketAuthToken } from "@/lib/socket";

type LoginPayload = {
  email: string;
  password: string;
};

type RegisterPayload = LoginPayload & {
  name: string;
};

type AuthResponse = {
  user: AuthUser;
  tokens: {
    accessToken: string;
  };
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);

  const clearAuth = useCallback(() => {
    disconnectSocket();
    setUser(null);
    setAccessToken(null);
    setApiAccessToken(null);
  }, []);

  const applyAuthResponse = useCallback((response: AuthResponse) => {
    setUser(response.user);
    setAccessToken(response.tokens.accessToken);
    setApiAccessToken(response.tokens.accessToken);
    setSocketAuthToken(response.tokens.accessToken);
  }, []);

  useEffect(() => {
    let isMounted = true;

    refreshRequest()
      .then((response) => {
        if (isMounted) {
          applyAuthResponse(response);
        }
      })
      .catch(() => {
        if (isMounted) {
          clearAuth();
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [applyAuthResponse, clearAuth]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      applyAuthResponse(await loginRequest(payload));
    },
    [applyAuthResponse]
  );

  const registerUser = useCallback(
    async (payload: RegisterPayload) => {
      applyAuthResponse(await registerRequest(payload));
    },
    [applyAuthResponse]
  );

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const value = useMemo(
    () => ({
      accessToken,
      isLoading,
      user,
      login,
      registerUser,
      logout,
    }),
    [accessToken, isLoading, user, login, registerUser, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
