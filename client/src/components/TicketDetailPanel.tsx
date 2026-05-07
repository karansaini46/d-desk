import ReactMarkdown from "react-markdown";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AuthUser,
  Ticket,
  TicketPriority,
  TicketStatus,
  UpdateTicketPayload,
} from "@/lib/api";
import {
  formatDateTime,
  priorityLabels,
  statusLabels,
  toDateInputValue,
} from "@/components/format";

type TicketDraft = {
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string;
  dueDate: string;
  labels: string[];
  acceptanceCriteria: string[];
  completedAcceptanceCriteria: string[];
};

const statusOptions: TicketStatus[] = [
  "todo",
  "in-progress",
  "done",
  "cancelled",
];
const priorityOptions: TicketPriority[] = ["low", "medium", "high", "urgent"];
const saveDelayMs = 600;

function getDraft(ticket: Ticket): TicketDraft {
  return {
    title: ticket.title,
    description: ticket.description ?? "",
    status: ticket.status,
    priority: ticket.priority,
    assigneeId: ticket.assigneeId ?? "",
    dueDate: toDateInputValue(ticket.dueDate),
    labels: ticket.labels,
    acceptanceCriteria: ticket.acceptanceCriteria,
    completedAcceptanceCriteria: ticket.completedAcceptanceCriteria,
  };
}

function areArraysEqual(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function getPatch(ticket: Ticket, draft: TicketDraft): UpdateTicketPayload {
  const patch: UpdateTicketPayload = {};
  const title = draft.title.trim();
  const description = draft.description.trim();
  const assigneeId = draft.assigneeId || null;
  const dueDate = draft.dueDate || null;

  if (title && title !== ticket.title) {
    patch.title = title;
  }

  if ((description || null) !== ticket.description) {
    patch.description = description || null;
  }

  if (draft.status !== ticket.status) {
    patch.status = draft.status;
  }

  if (draft.priority !== ticket.priority) {
    patch.priority = draft.priority;
  }

  if (assigneeId !== ticket.assigneeId) {
    patch.assigneeId = assigneeId;
  }

  if (dueDate !== toDateInputValue(ticket.dueDate)) {
    patch.dueDate = dueDate;
  }

  if (!areArraysEqual(draft.labels, ticket.labels)) {
    patch.labels = draft.labels;
  }

  if (!areArraysEqual(draft.acceptanceCriteria, ticket.acceptanceCriteria)) {
    patch.acceptanceCriteria = draft.acceptanceCriteria;
  }

  if (
    !areArraysEqual(
      draft.completedAcceptanceCriteria,
      ticket.completedAcceptanceCriteria
    )
  ) {
    patch.completedAcceptanceCriteria = draft.completedAcceptanceCriteria;
  }

  return patch;
}

function hasPatchValues(payload: UpdateTicketPayload): boolean {
  return Object.keys(payload).length > 0;
}

export function TicketDetailPanel({
  isSaving,
  onClose,
  onSave,
  ticket,
  users,
}: {
  isSaving: boolean;
  onClose: () => void;
  onSave: (ticketId: string, payload: UpdateTicketPayload) => void;
  ticket: Ticket;
  users: AuthUser[];
}) {
  const [draft, setDraft] = useState<TicketDraft>(() => getDraft(ticket));
  const [isDescriptionEditing, setIsDescriptionEditing] = useState(false);
  const [labelInput, setLabelInput] = useState("");
  const [criterionInput, setCriterionInput] = useState("");
  const [savedPulse, setSavedPulse] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof window.setTimeout> | null>(
    null
  );
  const lastTicketIdRef = useRef(ticket.id);
  const patch = useMemo(() => getPatch(ticket, draft), [draft, ticket]);
  const isDirty = hasPatchValues(patch);

  const clearTimer = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const flushSave = useCallback(() => {
    clearTimer();
    const nextPatch = getPatch(ticket, draft);

    if (hasPatchValues(nextPatch)) {
      onSave(ticket.id, nextPatch);
      setSavedPulse(true);
    }
  }, [clearTimer, draft, onSave, ticket]);

  const scheduleSave = useCallback(
    (nextDraft: TicketDraft) => {
      clearTimer();
      const nextPatch = getPatch(ticket, nextDraft);

      if (!hasPatchValues(nextPatch)) {
        return;
      }

      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        onSave(ticket.id, nextPatch);
        setSavedPulse(true);
      }, saveDelayMs);
    },
    [clearTimer, onSave, ticket]
  );

  const updateDraft = (nextDraft: TicketDraft) => {
    setDraft(nextDraft);
    scheduleSave(nextDraft);
  };

  useEffect(() => {
    if (lastTicketIdRef.current !== ticket.id) {
      lastTicketIdRef.current = ticket.id;
      clearTimer();
      setDraft(getDraft(ticket));
      setIsDescriptionEditing(false);
      setSavedPulse(false);
    }
  }, [clearTimer, ticket]);

  useEffect(() => {
    if (!isSaving && savedPulse && !isDirty) {
      const timeout = window.setTimeout(() => setSavedPulse(false), 1200);

      return () => window.clearTimeout(timeout);
    }
  }, [isDirty, isSaving, savedPulse]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }

      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        flushSave();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      clearTimer();
    };
  }, [clearTimer, flushSave, onClose]);

  const toggleCriterion = (criterion: string) => {
    const nextCompleted = draft.completedAcceptanceCriteria.includes(criterion)
      ? draft.completedAcceptanceCriteria.filter((item) => item !== criterion)
      : [...draft.completedAcceptanceCriteria, criterion];

    updateDraft({
      ...draft,
      completedAcceptanceCriteria: nextCompleted,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/10">
      <button
        aria-label="Close ticket details"
        className="hidden flex-1 cursor-default bg-black/10 lg:block"
        onClick={onClose}
        type="button"
      />
      <aside className="flex h-full w-full max-w-[420px] flex-col border-l border-surface-border bg-elevated/98 text-text-primary shadow-2xl backdrop-blur-sm">
        <header className="flex items-start justify-between gap-4 border-b border-surface-border px-5 py-4">
          <div>
            <p className="font-mono text-[11px] text-text-tertiary">
              {ticket.ticketKey}
            </p>
            <input
              className="mt-2 border-0 bg-transparent p-0 text-page-title font-medium text-text-primary focus:shadow-none"
              onBlur={flushSave}
              onChange={(event) =>
                updateDraft({
                  ...draft,
                  title: event.target.value,
                })
              }
              value={draft.title}
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[12px] text-[#6b6b6b]">
              {isSaving ? "Saving" : isDirty ? "Unsaved" : "Saved"}
            </span>
            <button
              aria-label="Close details"
              className="flex h-8 w-8 items-center justify-center rounded-button border border-surface-border bg-surface text-text-secondary hover:border-accent hover:text-text-primary"
              onClick={onClose}
              type="button"
            >
              x
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-2 text-label uppercase text-text-secondary">
                Status
                <select
                  className="font-mono"
                  onChange={(event) =>
                    updateDraft({
                      ...draft,
                      status: event.target.value as TicketStatus,
                    })
                  }
                  value={draft.status}
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {statusLabels[status]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-2 text-label uppercase text-text-secondary">
                Priority
                <select
                  className="font-mono"
                  onChange={(event) =>
                    updateDraft({
                      ...draft,
                      priority: event.target.value as TicketPriority,
                    })
                  }
                  value={draft.priority}
                >
                  {priorityOptions.map((priority) => (
                    <option key={priority} value={priority}>
                      {priorityLabels[priority]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-2 text-label uppercase text-text-secondary">
              Assignee
              <select
                className="font-mono"
                onChange={(event) =>
                  updateDraft({
                    ...draft,
                    assigneeId: event.target.value,
                  })
                }
                value={draft.assigneeId}
              >
                <option value="">Unassigned</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-2 text-label uppercase text-text-secondary">
              Due date
              <input
                className="font-mono [color-scheme:dark]"
                onChange={(event) =>
                  updateDraft({
                    ...draft,
                    dueDate: event.target.value,
                  })
                }
                type="date"
                value={draft.dueDate}
              />
            </label>

            <section className="rounded-card border border-surface-border bg-surface p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-label uppercase text-text-secondary">
                  Description
                </h3>
                <button
                  className="text-label text-text-tertiary hover:text-text-primary"
                  onClick={() => setIsDescriptionEditing(true)}
                  type="button"
                >
                  Edit
                </button>
              </div>
              {isDescriptionEditing ? (
                <textarea
                  autoFocus
                  className="min-h-36 w-full resize-y"
                  onBlur={() => {
                    setIsDescriptionEditing(false);
                    flushSave();
                  }}
                  onChange={(event) =>
                    updateDraft({
                      ...draft,
                      description: event.target.value,
                    })
                  }
                  value={draft.description}
                />
              ) : (
                <button
                  className="min-h-28 w-full rounded-card border border-surface-border bg-elevated p-3 text-left text-body leading-6 text-text-muted hover:border-accent/40"
                  onClick={() => setIsDescriptionEditing(true)}
                  type="button"
                >
                  {draft.description ? (
                    <ReactMarkdown>{draft.description}</ReactMarkdown>
                  ) : (
                    <span className="text-text-tertiary">
                      Click to add description
                    </span>
                  )}
                </button>
              )}
            </section>

            <section className="rounded-card border border-surface-border bg-surface p-4">
              <h3 className="mb-2 text-label uppercase text-text-secondary">
                Labels
              </h3>
              <div className="flex flex-wrap gap-2">
                {draft.labels.map((label) => (
                  <button
                    className="rounded-badge border border-accent/30 bg-accent/10 px-2 py-1 text-label normal-case tracking-normal text-accent"
                    key={label}
                    onClick={() =>
                      updateDraft({
                        ...draft,
                        labels: draft.labels.filter((item) => item !== label),
                      })
                    }
                    type="button"
                  >
                    {label} x
                  </button>
                ))}
              </div>
              <input
                className="mt-2 w-full"
                onChange={(event) => setLabelInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") {
                    return;
                  }

                  event.preventDefault();
                  const nextLabel = labelInput.trim();

                  if (!nextLabel || draft.labels.includes(nextLabel)) {
                    return;
                  }

                  setLabelInput("");
                  updateDraft({
                    ...draft,
                    labels: [...draft.labels, nextLabel],
                  });
                }}
                placeholder="Add label and press Enter"
                value={labelInput}
              />
            </section>

            <section className="rounded-card border border-surface-border bg-surface p-4">
              <h3 className="mb-2 text-label uppercase text-text-secondary">
                Acceptance criteria
              </h3>
              <div className="grid gap-2">
                {draft.acceptanceCriteria.map((criterion) => {
                  const checked =
                    draft.completedAcceptanceCriteria.includes(criterion);

                  return (
                    <label
                      className="flex items-start gap-2 rounded-card border border-surface-border bg-surface p-3 text-body text-text-muted"
                      key={criterion}
                    >
                      <input
                        checked={checked}
                        className="mt-0.5 h-4 w-4"
                        onChange={() => toggleCriterion(criterion)}
                        type="checkbox"
                      />
                      <span className={checked ? "line-through" : ""}>
                        {criterion}
                      </span>
                    </label>
                  );
                })}
              </div>
              <input
                className="mt-2 w-full"
                onChange={(event) => setCriterionInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") {
                    return;
                  }

                  event.preventDefault();
                  const criterion = criterionInput.trim();

                  if (
                    !criterion ||
                    draft.acceptanceCriteria.includes(criterion)
                  ) {
                    return;
                  }

                  setCriterionInput("");
                  updateDraft({
                    ...draft,
                    acceptanceCriteria: [
                      ...draft.acceptanceCriteria,
                      criterion,
                    ],
                  });
                }}
                placeholder="Add item and press Enter"
                value={criterionInput}
              />
            </section>

            <section className="rounded-card border border-surface-border bg-surface p-4">
              <h3 className="mb-3 text-label uppercase text-text-secondary">
                Activity
              </h3>
              {ticket.activities.length > 0 ? (
                <div className="grid gap-3">
                  {ticket.activities.map((activity) => (
                    <div
                      className="rounded-card border border-surface-border bg-surface p-3"
                      key={activity.id}
                    >
                      <p className="text-body text-text-muted">
                        {activity.message}
                      </p>
                      <p className="mt-1 text-[12px] text-[#6b6b6b]">
                        {formatDateTime(activity.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-card border border-surface-border bg-surface p-3 text-body text-[#3a3a3a]">
                  No activity yet
                </p>
              )}
            </section>
          </div>
        </div>
      </aside>
    </div>
  );
}
