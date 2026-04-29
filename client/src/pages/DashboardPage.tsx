import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-10 text-slate-50">
      <section className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-5xl flex-col justify-center gap-8">
        <div className="flex flex-col gap-4 border-b border-slate-800 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-teal-300">
              Dashboard
            </p>
            <h1 className="mt-3 text-4xl font-bold leading-tight sm:text-5xl">
              Welcome{user?.name ? `, ${user.name}` : ""}.
            </h1>
          </div>
          <button
            className="w-full rounded-md border border-slate-700 px-4 py-2.5 font-medium text-slate-100 transition hover:border-teal-300 hover:text-teal-200 sm:w-auto"
            disabled={isLoggingOut}
            onClick={handleLogout}
            type="button"
          >
            {isLoggingOut ? "Logging out..." : "Log out"}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Email</p>
            <p className="mt-2 break-words text-lg font-semibold text-white">
              {user?.email}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Session</p>
            <p className="mt-2 text-lg font-semibold text-white">Active</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Access</p>
            <p className="mt-2 text-lg font-semibold text-white">In memory</p>
          </div>
        </div>
      </section>
    </main>
  );
}
