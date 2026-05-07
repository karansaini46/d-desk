import { useDraggable } from "@dnd-kit/core";
import type { CSSProperties } from "react";
import type { Ticket } from "@/lib/api";
import {
  formatShortDate,
  getInitials,
  statusDotClasses,
} from "@/components/format";
import { PriorityBadge } from "@/components/TicketBadges";

export type TicketMenuAction = "edit" | "duplicate" | "delete";

export function TicketCard({
  isDragging,
  onMenuAction,
  onOpen,
  ticket,
}: {
  isDragging: boolean;
  onMenuAction: (ticket: Ticket, action: TicketMenuAction) => void;
  onOpen: (ticketId: string) => void;
  ticket: Ticket;
}) {
  const labels = ticket.labels ?? [];
  const ticketKey =
    ticket.ticketKey ??
    `DD-${String(ticket.ticketNumber ?? 0).padStart(2, "0")}`;
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: ticket.id,
    data: { status: ticket.status },
  });
  const style: CSSProperties = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
  };

  const openTicket = () => onOpen(ticket.id);

  return (
    <article
      {...attributes}
      className={`ticket-card group relative min-h-[128px] touch-none overflow-hidden p-[14px] ${
        isDragging ? "drag-ghost z-10" : ""
      }`}
      onClick={openTicket}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openTicket();
        }
      }}
      ref={setNodeRef}
      role="button"
      style={style}
      tabIndex={0}
      {...listeners}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 top-4 h-8 w-1 rounded-r-full ${statusDotClasses[ticket.status]}`}
      />
      <div
        className="absolute right-2 top-2 z-10 opacity-0 transition-opacity group-hover:opacity-100"
        onClick={(event) => {
          event.stopPropagation();
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <button
          aria-label="Ticket actions"
          className="rounded-button border border-surface-border bg-surface px-2 py-1 text-text-secondary shadow-glow hover:text-text-primary"
          type="button"
        >
          <span aria-hidden="true">...</span>
        </button>
        <div className="absolute right-0 top-8 hidden w-32 flex-col overflow-hidden rounded-card border border-elevated-border bg-elevated text-left shadow-glow group-focus-within:flex group-hover:flex">
          {(["edit", "duplicate", "delete"] as TicketMenuAction[]).map(
            (action) => (
              <button
                className="px-3 py-2 text-body capitalize text-text-secondary hover:bg-surface hover:text-text-primary"
                key={action}
                onClick={(event) => {
                  event.stopPropagation();
                  onMenuAction(ticket, action);
                }}
                type="button"
              >
                {action}
              </button>
            )
          )}
        </div>
      </div>

      <div className="flex items-start justify-between gap-3 pl-2 pr-6">
        <h3 className="break-words text-[13px] font-medium leading-5 text-[#f0f0f0]">
          {ticket.title}
        </h3>
        <PriorityBadge priority={ticket.priority} />
      </div>

      {ticket.dueDate ? (
        <p className="mt-3 pl-2 text-[11px] text-[#6b6b6b]">
          {formatShortDate(ticket.dueDate)}
        </p>
      ) : null}

      <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-3">
        <span className="font-mono text-[11px] text-[#3a3a3a]">
          {ticketKey}
        </span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1f1f1f] text-[11px] font-medium text-[#6b6b6b]">
          {getInitials(ticket.assignee?.name)}
        </span>
      </div>

      {labels.length > 0 ? (
        <div className="mt-8 flex gap-1 overflow-hidden pl-2 pr-8">
          {labels.slice(0, 3).map((label) => (
            <span
              className="h-1.5 min-w-8 flex-1 rounded-full bg-accent/25"
              key={label}
              title={label}
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}
