import type { TicketPriority, TicketStatus } from "@/lib/api";
import {
  priorityLabels,
  statusDotClasses,
  statusLabels,
} from "@/components/format";

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return (
    <span className={`priority-${priority}`}>{priorityLabels[priority]}</span>
  );
}

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-badge border border-surface-border bg-surface px-2 py-1 text-label text-text-secondary">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${statusDotClasses[status]}`}
      />
      {statusLabels[status]}
    </span>
  );
}
