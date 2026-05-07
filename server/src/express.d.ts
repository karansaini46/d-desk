import type { AuthenticatedUser } from "./auth-middleware.ts";

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export {};
