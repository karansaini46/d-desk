import { createContext } from "react";
import type { AuthUser } from "@/lib/api";

type LoginPayload = {
  email: string;
  password: string;
};

type RegisterPayload = LoginPayload & {
  name: string;
};

export type AuthContextValue = {
  accessToken: string | null;
  user: AuthUser | null;
  login: (payload: LoginPayload) => Promise<void>;
  registerUser: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
