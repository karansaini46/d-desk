import { TestCard } from "@/components/TestCard";

export default function App() {
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-16 text-slate-50">
      <div className="mx-auto flex max-w-4xl flex-col gap-10">
        <header className="space-y-4">
          <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
            Vite + React 18 + TypeScript
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Frontend workspace is ready.
          </h1>
          <p className="max-w-2xl text-base text-slate-300 sm:text-lg">
            Tailwind utilities are active and TypeScript path aliases resolve
            from
            <code className="ml-1 rounded bg-slate-800 px-2 py-1 text-sm text-cyan-200">
              @/
            </code>
            to <code className="ml-1 text-sm text-cyan-200">src/</code>.
          </p>
        </header>
        <TestCard />
      </div>
    </main>
  );
}
