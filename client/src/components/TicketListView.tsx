import { useMemo, useState } from "react";
import type { Ticket } from "@/lib/api";
import { formatDateTime, formatShortDate } from "@/components/format";
import { PriorityBadge, StatusBadge } from "@/components/TicketBadges";

type SortKey =
  | "ticketKey"
  | "title"
  | "status"
  | "priority"
  | "assignee"
  | "dueDate"
  | "createdAt";

type SortState = {
  key: SortKey;
  direction: "asc" | "desc";
};

const columns: Array<{ key: SortKey; label: string }> = [
  { key: "ticketKey", label: "Ticket ID" },
  { key: "title", label: "Title" },
  { key: "status", label: "Status" },
  { key: "priority", label: "Priority" },
  { key: "assignee", label: "Assignee" },
  { key: "dueDate", label: "Due Date" },
  { key: "createdAt", label: "Created At" },
];

function getSortValue(ticket: Ticket, key: SortKey): string | number {
  if (key === "assignee") {
    return ticket.assignee?.name ?? "";
  }

  if (key === "dueDate") {
    return ticket.dueDate ?? "";
  }

  return ticket[key];
}

export function TicketListView({
  onOpenTicket,
  tickets,
}: {
  onOpenTicket: (ticketId: string) => void;
  tickets: Ticket[];
}) {
  const [sort, setSort] = useState<SortState>({
    key: "createdAt",
    direction: "desc",
  });
  const sortedTickets = useMemo(() => {
    return [...tickets].sort((left, right) => {
      const leftValue = getSortValue(left, sort.key);
      const rightValue = getSortValue(right, sort.key);
      const comparison = String(leftValue).localeCompare(
        String(rightValue),
        undefined,
        {
          numeric: true,
        }
      );

      return sort.direction === "asc" ? comparison : -comparison;
    });
  }, [sort, tickets]);

  return (
    <div className="overflow-hidden rounded-card border border-surface-border">
      <div className="max-h-[calc(100vh-16rem)] overflow-auto">
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-elevated">
            <tr>
              {columns.map((column) => (
                <th
                  className="border-b border-surface-border px-4 py-3 text-label uppercase text-text-secondary"
                  key={column.key}
                >
                  <button
                    className="flex items-center gap-2 hover:text-text-primary"
                    onClick={() =>
                      setSort((current) => ({
                        key: column.key,
                        direction:
                          current.key === column.key &&
                          current.direction === "asc"
                            ? "desc"
                            : "asc",
                      }))
                    }
                    type="button"
                  >
                    {column.label}
                    <span className="font-mono text-text-tertiary">
                      {sort.key === column.key
                        ? sort.direction === "asc"
                          ? "^"
                          : "v"
                        : ""}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedTickets.map((ticket) => (
              <tr
                className="cursor-pointer border-b border-surface-border hover:bg-[#161616]"
                key={ticket.id}
                onClick={() => onOpenTicket(ticket.id)}
              >
                <td className="px-4 py-3 font-mono text-[12px] text-text-tertiary">
                  {ticket.ticketKey}
                </td>
                <td className="px-4 py-3 text-body font-medium text-text-primary">
                  {ticket.title}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={ticket.status} />
                </td>
                <td className="px-4 py-3">
                  <PriorityBadge priority={ticket.priority} />
                </td>
                <td className="px-4 py-3 text-body text-text-secondary">
                  {ticket.assignee?.name ?? "Unassigned"}
                </td>
                <td className="px-4 py-3 text-body text-text-secondary">
                  {ticket.dueDate ? formatShortDate(ticket.dueDate) : "-"}
                </td>
                <td className="px-4 py-3 font-mono text-[12px] text-text-secondary">
                  {formatDateTime(ticket.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
