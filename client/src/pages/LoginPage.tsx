import { useState, useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { ApiError } from "@/lib/api";

type AuthMode = "login" | "register";

type AuthFormValues = {
  name: string;
  email: string;
  password: string;
};

type LoginPageProps = {
  defaultMode?: AuthMode;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage({ defaultMode = "login" }: LoginPageProps) {
  const { accessToken, isLoading, login, registerUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>(defaultMode);

  useEffect(() => {
    if (!isLoading && accessToken) {
      navigate("/dashboard", { replace: true });
    }
  }, [accessToken, isLoading, navigate]);

  const [serverError, setServerError] = useState<string | null>(null);
  const [serverErrorFields, setServerErrorFields] = useState<Record<
    string,
    string[]
  > | null>(null);
  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);
  const isRegisterMode = mode === "register";
  const from =
    (location.state as { from?: { pathname?: string } } | null)?.from
      ?.pathname ?? "/dashboard";

  const {
    control,
    clearErrors,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthFormValues>({
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
    mode: "onBlur",
  });

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#0a0a0a]">
        <div
          aria-label="Loading"
          className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-teal-300"
          role="status"
        />
      </main>
    );
  }

  function selectMode(nextMode: AuthMode) {
    setMode(nextMode);
    setServerError(null);
    setServerErrorFields(null);
    setServerErrorCode(null);
    clearErrors();
  }

  function setFailureState(error: unknown, fallback: string) {
    if (error instanceof ApiError) {
      setServerError(error.message);
      setServerErrorFields(error.fields ?? null);
      setServerErrorCode(error.details?.errorCode ?? null);
      return;
    }

    setServerError(fallback);
    setServerErrorFields(null);
    setServerErrorCode(null);
  }

  const serverErrorHint =
    serverErrorCode === "P2021"
      ? "The database schema is not ready yet. Run the Prisma migrations for this database."
      : null;

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    setServerErrorFields(null);
    setServerErrorCode(null);

    try {
      if (isRegisterMode) {
        await registerUser({
          name: values.name.trim(),
          email: values.email.trim(),
          password: values.password,
        });
      } else {
        await login({
          email: values.email.trim(),
          password: values.password,
        });
      }

      navigate(from, { replace: true });
    } catch (error) {
      setFailureState(
        error,
        isRegisterMode ? "Unable to register." : "Unable to log in."
      );
    }
  });

  return (
    <main className="min-h-screen bg-bg-primary px-5 py-10 text-text-primary">
      <section className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <p className="text-section-header uppercase tracking-[0.08em] text-accent">
            {isRegisterMode ? "New account" : "Secure workspace"}
          </p>
          <h1 className="max-w-xl text-5xl font-semibold leading-tight text-text-primary">
            {isRegisterMode
              ? "Create an account and go straight to your dashboard."
              : "Sign in to continue your work."}
          </h1>
          <p className="max-w-lg text-body leading-7 text-text-muted">
            {isRegisterMode
              ? "Your session starts after registration, with refresh credentials handled by the server."
              : "Access stays active for the current session while refresh credentials are handled by the server."}
          </p>
        </div>

        <div className="bg-elevated border border-elevated-border rounded-modal p-6">
          <form noValidate onSubmit={onSubmit}>
            <div className="mb-6 border-b border-surface-border pb-4">
              <h2 className="text-page-title font-medium text-text-primary">
                {isRegisterMode ? "Register" : "Log in"}
              </h2>
              <p className="mt-2 text-body text-text-secondary">
                {isRegisterMode
                  ? "Enter your details to get started."
                  : "Enter your email and password."}
              </p>
            </div>

            <div
              aria-label="Authentication mode"
              className="mb-6 grid grid-cols-2 rounded-button border border-surface-border bg-surface p-1"
              role="tablist"
            >
              <button
                aria-selected={!isRegisterMode}
                className={`rounded-button px-3 py-2 text-button font-medium ${
                  !isRegisterMode
                    ? "bg-accent text-white"
                    : "text-text-secondary hover:text-text-primary"
                }`}
                onClick={() => selectMode("login")}
                role="tab"
                type="button"
              >
                Log in
              </button>
              <button
                aria-selected={isRegisterMode}
                className={`rounded-button px-3 py-2 text-button font-medium ${
                  isRegisterMode
                    ? "bg-accent text-white"
                    : "text-text-secondary hover:text-text-primary"
                }`}
                onClick={() => selectMode("register")}
                role="tab"
                type="button"
              >
                Register
              </button>
            </div>

            <div className="space-y-5">
              {isRegisterMode ? (
                <Controller
                  control={control}
                  name="name"
                  rules={{
                    validate: (value) =>
                      value.trim().length > 0 || "Name is required.",
                  }}
                  render={({ field }) => (
                    <label className="block">
                      <span className="text-label uppercase tracking-[0.08em] text-text-secondary">
                        Name
                      </span>
                      <input
                        {...field}
                        autoComplete="name"
                        className="mt-2 w-full"
                        type="text"
                      />
                      {errors.name ? (
                        <span className="mt-2 block text-body text-red-400">
                          {errors.name.message}
                        </span>
                      ) : null}
                    </label>
                  )}
                />
              ) : null}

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
                  minLength: isRegisterMode
                    ? {
                        value: 8,
                        message: "Password must be at least 8 characters.",
                      }
                    : undefined,
                }}
                render={({ field }) => (
                  <label className="block">
                    <span className="text-label uppercase tracking-[0.08em] text-text-secondary">
                      Password
                    </span>
                    <input
                      {...field}
                      autoComplete={
                        isRegisterMode ? "new-password" : "current-password"
                      }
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
                  <div>{serverError}</div>
                  {serverErrorCode ? (
                    <div className="mt-1 text-label text-red-200/80">
                      {serverErrorCode}
                    </div>
                  ) : null}
                  {serverErrorHint ? (
                    <div className="mt-2 text-body text-red-100">
                      {serverErrorHint}
                    </div>
                  ) : null}
                  {serverErrorFields && isRegisterMode ? (
                    <ul className="mt-2 space-y-1 text-body text-red-100">
                      {Object.entries(serverErrorFields).map(
                        ([fieldName, messages]) =>
                          messages.map((message) => (
                            <li key={`${fieldName}-${message}`}>
                              {fieldName}: {message}
                            </li>
                          ))
                      )}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              <button
                className="btn-primary w-full"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting
                  ? isRegisterMode
                    ? "Creating account..."
                    : "Logging in..."
                  : isRegisterMode
                    ? "Create account"
                    : "Log in"}
              </button>
            </div>

            <p className="mt-6 text-center text-body text-text-secondary">
              {isRegisterMode ? (
                <>
                  Already registered?{" "}
                  <button
                    className="font-medium text-accent transition-colors duration-150 hover:text-text-primary"
                    onClick={() => selectMode("login")}
                    type="button"
                  >
                    Log in
                  </button>
                </>
              ) : (
                <>
                  Need an account?{" "}
                  <button
                    className="font-medium text-accent transition-colors duration-150 hover:text-text-primary"
                    onClick={() => selectMode("register")}
                    type="button"
                  >
                    Register
                  </button>
                </>
              )}
            </p>
          </form>
        </div>
      </section>
    </main>
  );
}
