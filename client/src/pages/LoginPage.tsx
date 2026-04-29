import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { ApiError } from "@/lib/api";

type LoginFormValues = {
  email: string;
  password: string;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from
      ?.pathname ?? "/dashboard";
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    defaultValues: {
      email: "",
      password: "",
    },
    mode: "onBlur",
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);

    try {
      await login({
        email: values.email.trim(),
        password: values.password,
      });
      navigate(from, { replace: true });
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : "Unable to log in."
      );
    }
  });

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-10 text-slate-50">
      <section className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1fr_420px]">
        <div className="space-y-5">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-teal-300">
            Secure workspace
          </p>
          <h1 className="max-w-xl text-4xl font-bold leading-tight sm:text-5xl">
            Sign in to continue your work.
          </h1>
          <p className="max-w-lg text-base leading-7 text-slate-300">
            Access stays active for the current session while refresh
            credentials are handled by the server.
          </p>
        </div>

        <form
          className="rounded-lg border border-slate-800 bg-slate-900/80 p-6 shadow-2xl shadow-slate-950/40"
          noValidate
          onSubmit={onSubmit}
        >
          <div className="mb-6">
            <h2 className="text-2xl font-semibold text-white">Log in</h2>
            <p className="mt-2 text-sm text-slate-400">
              Enter your email and password.
            </p>
          </div>

          <div className="space-y-5">
            <Controller
              control={control}
              name="email"
              rules={{
                required: "Email is required.",
                pattern: {
                  value: emailPattern,
                  message: "Enter a valid email address.",
                },
              }}
              render={({ field }) => (
                <label className="block">
                  <span className="text-sm font-medium text-slate-200">
                    Email
                  </span>
                  <input
                    {...field}
                    autoComplete="email"
                    className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none transition focus:border-teal-300 focus:ring-2 focus:ring-teal-300/20"
                    type="email"
                  />
                  {errors.email ? (
                    <span className="mt-2 block text-sm text-rose-300">
                      {errors.email.message}
                    </span>
                  ) : null}
                </label>
              )}
            />

            <Controller
              control={control}
              name="password"
              rules={{
                required: "Password is required.",
              }}
              render={({ field }) => (
                <label className="block">
                  <span className="text-sm font-medium text-slate-200">
                    Password
                  </span>
                  <input
                    {...field}
                    autoComplete="current-password"
                    className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none transition focus:border-teal-300 focus:ring-2 focus:ring-teal-300/20"
                    type="password"
                  />
                  {errors.password ? (
                    <span className="mt-2 block text-sm text-rose-300">
                      {errors.password.message}
                    </span>
                  ) : null}
                </label>
              )}
            />

            {serverError ? (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-100">
                {serverError}
              </div>
            ) : null}

            <button
              className="w-full rounded-md bg-teal-300 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-teal-200 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-300"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? "Logging in..." : "Log in"}
            </button>
          </div>

          <p className="mt-6 text-center text-sm text-slate-400">
            Need an account?{" "}
            <Link
              className="font-medium text-teal-300 hover:text-teal-200"
              to="/register"
            >
              Register
            </Link>
          </p>
        </form>
      </section>
    </main>
  );
}
