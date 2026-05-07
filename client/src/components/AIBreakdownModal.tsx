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
  type Ticket,
} from "@/lib/api";

type AIBreakdownModalProps = {
  disabled?: boolean;
  projectId: string;
  onTicketsCreated?: (tickets: Ticket[]) => void;
};

const characterLimit = 150;
const cooldownMs = 10_000;
const bulkCreateFailureMessage =
  "Some tickets could not be created - please try again.";

const priorityStyles: Record<TicketPriority, string> = {
  low: "border-priority-low/40 bg-priority-low-bg text-priority-low",
  medium:
    "border-priority-medium/40 bg-priority-medium-bg text-priority-medium",
  high: "border-priority-high/40 bg-priority-high-bg text-priority-high",
  urgent: "border-accent/40 bg-accent/10 text-accent",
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
  onTicketsCreated,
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

  const handleCreateTicketsClick = async () => {
    if (selectedTasks.length === 0 || createRequestPendingRef.current) {
      return;
    }

    createRequestPendingRef.current = true;
    setIsCreating(true);

    try {
      const createdTickets = await createTicketsBulkRequest({
        projectId,
        payload: selectedTasks.map((task) => ({
          title: task.title,
          description: task.description,
          priority: task.priority,
          acceptanceCriteria: task.acceptanceCriteria,
        })),
      });

      onTicketsCreated?.(createdTickets);
      showErrorToast(`${createdTickets.length} ticket(s) created.`);
      closeModal();
    } catch (error) {
      showErrorToast(getErrorMessage(error, bulkCreateFailureMessage));
    } finally {
      createRequestPendingRef.current = false;
      setIsCreating(false);
    }
  };

  return (
    <>
      <button
        className="btn-ghost w-full border-accent/70 bg-accent/10 text-accent hover:border-accent hover:bg-accent/15 disabled:border-elevated-border disabled:bg-surface disabled:text-text-tertiary sm:w-auto"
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
          className="fixed right-4 top-4 z-[70] max-w-sm rounded-card border border-red-500/40 bg-red-500/10 px-4 py-3 text-body font-medium text-red-100 shadow-glow"
          role="alert"
        >
          {toastMessage}
        </div>
      ) : null}

      {isOpen ? (
        <div className="modal-overlay">
          <div className="modal-content max-w-3xl">
            <header className="flex items-start justify-between gap-4 border-b border-surface-border px-5 py-4">
              <div>
                <p className="text-label uppercase tracking-[0.08em] text-accent">
                  Project board
                </p>
                <h2
                  className="mt-2 text-page-title font-medium text-text-primary"
                  id="breakdown-modal-title"
                >
                  AI Breakdown
                </h2>
              </div>

              <button className="btn-ghost" onClick={closeModal} type="button">
                Close
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <form className="space-y-4" onSubmit={handleSubmit}>
                <label className="block">
                  <span className="text-label uppercase tracking-[0.08em] text-text-secondary">
                    Task description
                  </span>
                  <textarea
                    className="mt-2 min-h-28 w-full resize-none"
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

                <div className="flex flex-col gap-2 text-body text-text-secondary sm:flex-row sm:items-center sm:justify-between">
                  <span>Be specific and concise.</span>
                  <span>
                    {description.length}/{characterLimit}
                  </span>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    className="btn-primary"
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
                    <span className="text-body text-text-secondary">
                      {selectedTasks.length} of {tasks.length} selected
                    </span>
                  ) : null}
                </div>
              </form>

              <div className="mt-6 space-y-3">
                {isLoading
                  ? Array.from({ length: 3 }).map((_, index) => (
                      <div className="skeleton p-4" key={index}>
                        <div className="flex items-start justify-between gap-4">
                          <div className="h-4 w-2/3 rounded bg-skeleton-shimmer" />
                          <div className="h-6 w-16 rounded-badge bg-skeleton-shimmer" />
                        </div>
                        <div className="mt-4 h-3 w-full rounded bg-skeleton-shimmer" />
                        <div className="mt-2 h-3 w-5/6 rounded bg-skeleton-shimmer" />
                        <div className="mt-4 grid gap-2">
                          <div className="h-3 w-4/5 rounded bg-skeleton-shimmer" />
                          <div className="h-3 w-3/4 rounded bg-skeleton-shimmer" />
                        </div>
                      </div>
                    ))
                  : null}

                {!isLoading && tasks.length > 0
                  ? tasks.map((task, index) => (
                      <label
                        className={`block cursor-pointer rounded-card border p-4 transition border-l-2 ${
                          selectedTaskIndexes.has(index)
                            ? "border-accent bg-elevated shadow-glow-accent border-l-accent"
                            : "border-surface-border bg-surface hover:border-elevated-border border-l-transparent opacity-100"
                        }`}
                        key={`${task.title}-${index}`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            checked={selectedTaskIndexes.has(index)}
                            className="mt-1 h-4 w-4 accent-accent"
                            onChange={() => toggleTask(index)}
                            type="checkbox"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <h3 className="text-base font-medium leading-snug text-text-primary">
                                {task.title}
                              </h3>
                              <span
                                className={`w-fit shrink-0 rounded-badge border px-2.5 py-1 text-label font-semibold uppercase ${priorityStyles[task.priority]}`}
                              >
                                {task.priority}
                              </span>
                            </div>

                            <p className="mt-3 text-body leading-6 text-text-muted">
                              {task.description}
                            </p>

                            <div className="mt-4">
                              <p className="text-label uppercase tracking-[0.08em] text-text-tertiary">
                                Acceptance criteria
                              </p>
                              <ul className="mt-2 list-disc space-y-1 pl-5 text-body leading-6 text-text-muted">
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

            <footer className="flex flex-col-reverse gap-3 border-t border-surface-border px-5 py-4 sm:flex-row sm:items-center sm:justify-end">
              <button className="btn-ghost" onClick={closeModal} type="button">
                Cancel
              </button>
              <button
                className="btn-primary inline-flex items-center justify-center gap-2"
                disabled={
                  selectedTasks.length === 0 ||
                  tasks.length === 0 ||
                  isCreating ||
                  isLoading
                }
                onClick={handleCreateTicketsClick}
                type="button"
              >
                {isCreating ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-text-primary/30 border-t-text-primary"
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
