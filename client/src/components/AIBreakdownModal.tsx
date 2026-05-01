import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  breakdownTaskRequest,
  createTicketsBulkRequest,
  type TaskBreakdownItem,
  type TicketPriority,
} from "@/lib/api";

type AIBreakdownModalProps = {
  disabled?: boolean;
  projectId: string;
};

const characterLimit = 150;
const cooldownMs = 10_000;
const bulkCreateFailureMessage =
  "Some tickets could not be created — please try again.";

const priorityStyles: Record<TicketPriority, string> = {
  low: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  medium: "border-amber-500/40 bg-amber-500/10 text-amber-100",
  high: "border-rose-500/40 bg-rose-500/10 text-rose-100",
};

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function getCooldownSeconds(cooldownUntil: number | null): number {
  if (!cooldownUntil) {
    return 0;
  }

  return Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
}

export function AIBreakdownModal({
  disabled = false,
  projectId,
}: AIBreakdownModalProps) {
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedTaskIndexes, setSelectedTaskIndexes] = useState<Set<number>>(
    () => new Set()
  );
  const [tasks, setTasks] = useState<TaskBreakdownItem[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const breakdownControllerRef = useRef<AbortController | null>(null);
  const createRequestPendingRef = useRef(false);
  const toastTimeoutRef = useRef<ReturnType<typeof window.setTimeout> | null>(
    null
  );

  const selectedTasks = useMemo(
    () => tasks.filter((_, index) => selectedTaskIndexes.has(index)),
    [selectedTaskIndexes, tasks]
  );
  const trimmedDescription = description.trim();
  const canSubmit =
    trimmedDescription.length > 0 && !isLoading && cooldownRemaining === 0;

  const startCooldown = useCallback(() => {
    const nextCooldownUntil = Date.now() + cooldownMs;

    setCooldownUntil(nextCooldownUntil);
    setCooldownRemaining(getCooldownSeconds(nextCooldownUntil));
  }, []);

  const showErrorToast = useCallback((message: string) => {
    if (toastTimeoutRef.current) {
      window.clearTimeout(toastTimeoutRef.current);
    }

    setToastMessage(message);
    toastTimeoutRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimeoutRef.current = null;
    }, 4_000);
  }, []);

  const resetModal = useCallback(() => {
    setDescription("");
    setSelectedTaskIndexes(new Set());
    setTasks([]);
  }, []);

  const closeModal = useCallback(() => {
    if (breakdownControllerRef.current) {
      breakdownControllerRef.current.abort();
      breakdownControllerRef.current = null;
    }

    if (isLoading) {
      startCooldown();
    }

    setIsCreating(false);
    setIsLoading(false);
    setIsOpen(false);
    resetModal();
  }, [isLoading, resetModal, startCooldown]);

  useEffect(() => {
    if (!cooldownUntil) {
      return;
    }

    const updateRemaining = () => {
      const nextRemaining = getCooldownSeconds(cooldownUntil);

      setCooldownRemaining(nextRemaining);

      if (nextRemaining === 0) {
        setCooldownUntil(null);
      }
    };

    updateRemaining();
    const intervalId = window.setInterval(updateRemaining, 250);

    return () => window.clearInterval(intervalId);
  }, [cooldownUntil]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeModal, isOpen]);

  useEffect(() => {
    return () => {
      breakdownControllerRef.current?.abort();

      if (toastTimeoutRef.current) {
        window.clearTimeout(toastTimeoutRef.current);
      }
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    const controller = new AbortController();

    breakdownControllerRef.current?.abort();
    breakdownControllerRef.current = controller;
    setIsLoading(true);
    setTasks([]);
    setSelectedTaskIndexes(new Set());

    try {
      const nextTasks = await breakdownTaskRequest(
        trimmedDescription,
        controller.signal
      );

      setTasks(nextTasks);
      setSelectedTaskIndexes(new Set(nextTasks.map((_, index) => index)));
    } catch (error) {
      if (!controller.signal.aborted) {
        showErrorToast(getErrorMessage(error, "Unable to break down task."));
      }
    } finally {
      if (breakdownControllerRef.current === controller) {
        breakdownControllerRef.current = null;
        setIsLoading(false);
        startCooldown();
      }
    }
  };

  const toggleTask = (taskIndex: number) => {
    setSelectedTaskIndexes((current) => {
      const next = new Set(current);

      if (next.has(taskIndex)) {
        next.delete(taskIndex);
      } else {
        next.add(taskIndex);
      }

      return next;
    });
  };

  const handleCreateTickets = async () => {
    if (selectedTasks.length === 0 || createRequestPendingRef.current) {
      return;
    }

    createRequestPendingRef.current = true;
    setIsCreating(true);

    try {
      await createTicketsBulkRequest({
        projectId,
        payload: selectedTasks.map((task) => ({
          title: task.title,
          description: task.description,
          priority: task.priority,
          acceptanceCriteria: task.acceptanceCriteria,
        })),
      });

      closeModal();
    } catch {
      showErrorToast(bulkCreateFailureMessage);
    } finally {
      createRequestPendingRef.current = false;
      setIsCreating(false);
    }
  };

  return (
    <>
      <button
        className="w-full rounded-md border border-teal-400/70 bg-teal-400/10 px-4 py-2.5 text-center font-semibold text-teal-100 transition hover:border-teal-200 hover:bg-teal-400/15 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-900 disabled:text-slate-500 sm:w-auto"
        disabled={disabled}
        onClick={() => {
          resetModal();
          setIsOpen(true);
        }}
        type="button"
      >
        ✨ AI Breakdown
      </button>

      {toastMessage ? (
        <div
          className="fixed right-4 top-4 z-[70] max-w-sm rounded-md border border-red-700/70 bg-red-950 px-4 py-3 text-sm font-medium text-red-100 shadow-xl shadow-slate-950/40"
          role="alert"
        >
          {toastMessage}
        </div>
      ) : null}

      {isOpen ? (
        <div
          aria-labelledby="breakdown-modal-title"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 px-4 py-6"
          role="dialog"
        >
          <div className="flex max-h-full w-full max-w-3xl flex-col rounded-lg border border-slate-800 bg-slate-950 shadow-2xl shadow-slate-950">
            <header className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-teal-300">
                  Project board
                </p>
                <h2
                  className="mt-2 text-xl font-semibold text-white"
                  id="breakdown-modal-title"
                >
                  AI Breakdown
                </h2>
              </div>

              <button
                className="rounded-md border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:border-teal-300 hover:text-teal-200"
                onClick={closeModal}
                type="button"
              >
                Close
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <form className="space-y-4" onSubmit={handleSubmit}>
                <label className="block">
                  <span className="text-sm font-semibold text-slate-200">
                    Task description
                  </span>
                  <textarea
                    className="mt-2 min-h-28 w-full resize-none rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-teal-300"
                    maxLength={characterLimit}
                    onChange={(event) =>
                      setDescription(
                        event.target.value.slice(0, characterLimit)
                      )
                    }
                    placeholder="Add a short task description"
                    value={description}
                  />
                </label>

                <div className="flex flex-col gap-2 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between">
                  <span>Be specific and concise.</span>
                  <span>
                    {description.length}/{characterLimit}
                  </span>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    className="rounded-md bg-teal-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                    disabled={!canSubmit}
                    type="submit"
                  >
                    {isLoading
                      ? "Loading..."
                      : cooldownRemaining > 0
                        ? `Try again in ${cooldownRemaining}s`
                        : "Preview sub-tasks"}
                  </button>

                  {tasks.length > 0 ? (
                    <span className="text-sm text-slate-400">
                      {selectedTasks.length} of {tasks.length} selected
                    </span>
                  ) : null}
                </div>
              </form>

              <div className="mt-6 space-y-3">
                {isLoading
                  ? Array.from({ length: 3 }).map((_, index) => (
                      <div
                        className="animate-pulse rounded-lg border border-slate-800 bg-slate-900 p-4"
                        key={index}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="h-4 w-2/3 rounded bg-slate-700" />
                          <div className="h-6 w-16 rounded-full bg-slate-800" />
                        </div>
                        <div className="mt-4 h-3 w-full rounded bg-slate-800" />
                        <div className="mt-2 h-3 w-5/6 rounded bg-slate-800" />
                        <div className="mt-4 grid gap-2">
                          <div className="h-3 w-4/5 rounded bg-slate-800" />
                          <div className="h-3 w-3/4 rounded bg-slate-800" />
                        </div>
                      </div>
                    ))
                  : null}

                {!isLoading && tasks.length > 0
                  ? tasks.map((task, index) => (
                      <label
                        className={`block cursor-pointer rounded-lg border p-4 transition ${
                          selectedTaskIndexes.has(index)
                            ? "border-teal-400 bg-teal-400/10"
                            : "border-slate-800 bg-slate-900 hover:border-slate-700"
                        }`}
                        key={`${task.title}-${index}`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            checked={selectedTaskIndexes.has(index)}
                            className="mt-1 h-4 w-4 accent-teal-400"
                            onChange={() => toggleTask(index)}
                            type="checkbox"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <h3 className="text-base font-semibold leading-snug text-white">
                                {task.title}
                              </h3>
                              <span
                                className={`w-fit shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold uppercase ${priorityStyles[task.priority]}`}
                              >
                                {task.priority}
                              </span>
                            </div>

                            <p className="mt-3 text-sm leading-6 text-slate-300">
                              {task.description}
                            </p>

                            <div className="mt-4">
                              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                                Acceptance criteria
                              </p>
                              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-300">
                                {task.acceptanceCriteria.map(
                                  (criterion, criterionIndex) => (
                                    <li key={`${criterion}-${criterionIndex}`}>
                                      {criterion}
                                    </li>
                                  )
                                )}
                              </ul>
                            </div>
                          </div>
                        </div>
                      </label>
                    ))
                  : null}
              </div>
            </div>

            <footer className="flex flex-col-reverse gap-3 border-t border-slate-800 px-5 py-4 sm:flex-row sm:items-center sm:justify-end">
              <button
                className="rounded-md border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-teal-300 hover:text-teal-200"
                onClick={closeModal}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex items-center justify-center gap-2 rounded-md bg-teal-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                disabled={
                  selectedTasks.length === 0 ||
                  tasks.length === 0 ||
                  isCreating ||
                  isLoading
                }
                onClick={handleCreateTickets}
                type="button"
              >
                {isCreating ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-slate-950/30 border-t-slate-950"
                    />
                    Creating...
                  </>
                ) : (
                  "Create tickets"
                )}
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}
