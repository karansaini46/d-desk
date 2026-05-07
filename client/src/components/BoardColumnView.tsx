import { useDroppable } from "@dnd-kit/core";
import type { Ticket, TicketStatus } from "@/lib/api";
import { statusLabels } from "@/components/format";
import { InlineTicketInput } from "@/components/InlineTicketInput";
import { TicketCard, type TicketMenuAction } from "@/components/TicketCard";

export type BoardColumn = {
  status: TicketStatus;
  title: string;
};

export function BoardColumnView({
  activeTicketId,
  addError,
  addingStatus,
  column,
  isCreating,
  onCancelAdd,
  onCreateTicket,
  onMenuAction,
  onOpenTicket,
  onStartAdd,
  tickets,
}: {
  activeTicketId: string | null;
  addError?: string | null;
  addingStatus: TicketStatus | null;
  column: BoardColumn;
  isCreating: boolean;
  onCancelAdd: () => void;
  onCreateTicket: (status: TicketStatus, title: string) => void;
  onMenuAction: (ticket: Ticket, action: TicketMenuAction) => void;
  onOpenTicket: (ticketId: string) => void;
  onStartAdd: (status: TicketStatus) => void;
  tickets: Ticket[];
}) {
  const { isOver, setNodeRef } = useDroppable({ id: column.status });
  const isAdding = addingStatus === column.status;

  return (
    <section
      aria-label={column.title}
      className={`kanban-column flex min-h-[34rem] w-[18rem] shrink-0 flex-col rounded-card border sm:w-[20rem] lg:w-auto lg:min-w-0 ${
        isOver ? "border-accent shadow-glow" : "border-surface-border"
      }`}
      ref={setNodeRef}
    >
      <header className="flex items-center justify-between border-b border-surface-border px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-section-header uppercase text-text-secondary">
            {statusLabels[column.status]}
          </h2>
          <span className="rounded-badge bg-surface px-2 py-0.5 font-mono text-[11px] text-text-secondary">
            {tickets.length}
          </span>
        </div>
        <button
          aria-label={`Add ticket to ${column.title}`}
          className="flex h-7 w-7 items-center justify-center rounded-button border border-surface-border bg-surface text-text-secondary hover:border-accent hover:text-text-primary"
          onClick={() => onStartAdd(column.status)}
          type="button"
        >
          +
        </button>
      </header>

      <div className="flex flex-1 flex-col gap-3 p-3">
        {isAdding ? (
          <InlineTicketInput
            disabled={isCreating}
            error={addError}
            onCancel={onCancelAdd}
            onCreate={(title) => onCreateTicket(column.status, title)}
          />
        ) : null}

        {tickets.length > 0 ? (
          tickets.map((ticket) => (
            <TicketCard
              isDragging={activeTicketId === ticket.id}
              key={ticket.id}
              onMenuAction={onMenuAction}
              onOpen={onOpenTicket}
              ticket={ticket}
            />
          ))
        ) : !isAdding ? (
          <button
            className="flex min-h-32 flex-1 flex-col items-center justify-center gap-2 rounded-card border border-dashed border-[#1f1f1f] px-4 py-8 text-center text-label text-[#3a3a3a] hover:border-accent/50 hover:text-text-secondary"
            onClick={() => onStartAdd(column.status)}
            type="button"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#1f1f1f] text-base">
              +
            </span>
            No tickets
          </button>
        ) : null}
      </div>
    </section>
  );
}
