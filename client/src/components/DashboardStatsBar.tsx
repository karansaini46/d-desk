import type { DashboardStats } from "@/lib/api";

export function DashboardStatsBar({ stats }: { stats: DashboardStats }) {
  const items = [
    { label: "Total Projects", value: stats.totalProjects },
    { label: "Total Tickets", value: stats.totalTickets },
    { label: "Completed This Week", value: stats.completedThisWeek },
    { label: "In Progress", value: stats.inProgress },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <div
          className="rounded-card border border-surface-border bg-surface p-4"
          key={item.label}
        >
          <p className="text-2xl font-semibold text-text-primary">
            {item.value}
          </p>
          <p className="mt-1 text-label uppercase text-text-secondary">
            {item.label}
          </p>
        </div>
      ))}
    </div>
  );
}
