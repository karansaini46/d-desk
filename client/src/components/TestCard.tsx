const checks = [
  "Vite dev server is pinned to localhost:5173",
  "Tailwind utility classes style this card",
  "The import path for this component resolves via @/components/TestCard",
];

export function TestCard() {
  return (
    <section className="rounded-3xl border border-cyan-400/30 bg-slate-900/80 p-8 shadow-2xl shadow-cyan-950/40 backdrop-blur">
      <div className="mb-6 inline-flex items-center rounded-full bg-cyan-400/10 px-3 py-1 text-sm font-medium text-cyan-200">
        Verification component
      </div>
      <ul className="space-y-3 text-sm text-slate-200 sm:text-base">
        {checks.map((check) => (
          <li key={check} className="flex items-start gap-3">
            <span className="mt-1 h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span>{check}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
