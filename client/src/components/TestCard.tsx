const checks = [
  "Vite dev server is pinned to localhost:5173",
  "Tailwind utility classes style this card",
  "The import path for this component resolves via @/components/TestCard",
];

export function TestCard() {
  return (
    <section className="rounded-modal border border-elevated-border bg-elevated p-8 shadow-glow">
      <div className="mb-6 inline-flex items-center rounded-badge bg-accent/10 px-3 py-1 text-label font-medium text-accent">
        Verification component
      </div>
      <ul className="space-y-3 text-body text-text-primary sm:text-base">
        {checks.map((check) => (
          <li key={check} className="flex items-start gap-3">
            <span className="mt-1 h-2.5 w-2.5 rounded-full bg-priority-low" />
            <span>{check}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
