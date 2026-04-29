import { useCallback, useMemo, useState, type ReactNode } from "react";
import { AuthContext } from "@/auth/AuthContext";
import { loginRequest, registerRequest, type AuthUser } from "@/lib/api";

type LoginPayload = {
  email: string;
  password: string;
};

type RegisterPayload = LoginPayload & {
  name: string;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const applyAuthResponse = useCallback(
    (response: { user: AuthUser; tokens: { accessToken: string } }) => {
      setUser(response.user);
      setAccessToken(response.tokens.accessToken);
    },
    []
  );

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

  const logout = useCallback(() => {
    setUser(null);
    setAccessToken(null);
  }, []);

  const value = useMemo(
    () => ({
      accessToken,
      user,
      login,
      registerUser,
      logout,
    }),
    [accessToken, user, login, registerUser, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
