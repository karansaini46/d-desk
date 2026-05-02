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
    <main className="min-h-screen bg-bg-primary px-5 py-10 text-text-primary">
      <section className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <p className="text-section-header uppercase tracking-[0.08em] text-accent">
            Secure workspace
          </p>
          <h1 className="max-w-xl text-5xl font-semibold leading-tight text-text-primary">
            Sign in to continue your work.
          </h1>
          <p className="max-w-lg text-body leading-7 text-text-muted">
            Access stays active for the current session while refresh
            credentials are handled by the server.
          </p>
        </div>

        <div className="bg-elevated border border-elevated-border rounded-modal p-6">
          <form noValidate onSubmit={onSubmit}>
            <div className="mb-6 border-b border-surface-border pb-4">
              <h2 className="text-page-title font-medium text-text-primary">
                Log in
              </h2>
              <p className="mt-2 text-body text-text-secondary">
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
                    <span className="text-label uppercase tracking-[0.08em] text-text-secondary">
                      Email
                    </span>
                    <input
                      {...field}
                      autoComplete="email"
                      className="mt-2 w-full"
                      type="email"
                    />
                    {errors.email ? (
                      <span className="mt-2 block text-body text-red-400">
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
                    <span className="text-label uppercase tracking-[0.08em] text-text-secondary">
                      Password
                    </span>
                    <input
                      {...field}
                      autoComplete="current-password"
                      className="mt-2 w-full"
                      type="password"
                    />
                    {errors.password ? (
                      <span className="mt-2 block text-body text-red-400">
                        {errors.password.message}
                      </span>
                    ) : null}
                  </label>
                )}
              />

              {serverError ? (
                <div className="border border-red-500/40 bg-red-500/10 rounded-button px-3 py-2 text-body text-red-100">
                  {serverError}
                </div>
              ) : null}

              <button
                className="btn-primary w-full"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting ? "Logging in..." : "Log in"}
              </button>
            </div>

            <p className="mt-6 text-center text-body text-text-secondary">
              Need an account?{" "}
              <Link
                className="font-medium text-accent hover:text-text-primary transition-colors duration-150"
                to="/register"
              >
                Register
              </Link>
            </p>
          </form>
        </div>
      </section>
    </main>
  );
}
