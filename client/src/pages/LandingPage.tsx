import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";

type MockTicket = {
  title: string;
  priority: "low" | "medium" | "high" | "urgent";
  description: string;
  acceptanceCriteria: string[];
};

const mockBreakdowns: Record<string, MockTicket[]> = {
  default: [
    {
      title: "Create settings page layout & sidebar navigation",
      priority: "medium",
      description:
        "Build the responsive layout grid for the settings dashboard with interactive sidebar navigation links.",
      acceptanceCriteria: [
        "Add business profile tab",
        "Add billing & usage tab",
        "Implement active tab state in route query params",
      ],
    },
    {
      title: "Implement profile logo upload functionality",
      priority: "high",
      description:
        "Configure file selection and profile image upload pipeline with size limits and instant previews.",
      acceptanceCriteria: [
        "Support drag-and-drop file upload zone",
        "Enforce file limit of 2MB (JPEG/PNG only)",
        "Show optimistic local image preview upon selection",
      ],
    },
    {
      title: "Implement invoice defaults form validation",
      priority: "low",
      description:
        "Build form schema validations using React Hook Form to ensure company info is structured correctly.",
      acceptanceCriteria: [
        "Validate company name & email fields",
        "Configure auto-save state after 1s of inactivity",
        "Show inline error alerts for invalid field inputs",
      ],
    },
  ],
  analytics: [
    {
      title: "Set up Prisma schema and analytics metrics model",
      priority: "high",
      description:
        "Create the analytics database model to track page views, click rates, and unique visitor metrics.",
      acceptanceCriteria: [
        "Define Metric model with relational user references",
        "Run Prisma migration in local environment",
        "Add seeds for initial development testing",
      ],
    },
    {
      title: "Build server analytics collection endpoint",
      priority: "medium",
      description:
        "Implement a REST endpoint to receive batch analytics payloads and queue them for ingestion.",
      acceptanceCriteria: [
        "Define POST /api/metrics endpoint with Zod schema validation",
        "Support authorization tokens for client tracking",
        "Add unit tests for failure/edge cases",
      ],
    },
  ],
};

const mockCommands = [
  { keys: "N", label: "Create new ticket", category: "Action" },
  { keys: "P", label: "Search projects...", category: "Navigation" },
  { keys: "S", label: "Open board shortcuts", category: "Help" },
  { keys: "C", label: "Toggle chat panel", category: "Action" },
  { keys: "L", label: "Sign out of account", category: "Account" },
];

export function LandingPage() {
  const navigate = useNavigate();
  const { accessToken, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && accessToken) {
      navigate("/dashboard", { replace: true });
    }
  }, [accessToken, isLoading, navigate]);

  // Interactive AI Breakdown Sandbox State
  const [aiInput, setAiInput] = useState("Build user settings page");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResults, setAiResults] = useState<MockTicket[]>([]);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  // Command Palette State
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [selectedCommandIndex, setSelectedCommandIndex] = useState(0);
  const [paletteFeedback, setPaletteFeedback] = useState<string | null>(null);

  // Keyboard Shortcuts Modal State
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  const paletteInputRef = useRef<HTMLInputElement>(null);

  // Focus palette search on key press or handle global shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Toggle shortcuts modal with '?'
      if (e.key === "?" && !isPaletteOpen && e.target === document.body) {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
      }

      // Toggle command palette with Ctrl+K / Cmd+K
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
        setPaletteFeedback(null);
        setPaletteQuery("");
        setSelectedCommandIndex(0);
      }

      // Close panels on Escape
      if (e.key === "Escape") {
        setIsPaletteOpen(false);
        setIsShortcutsOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPaletteOpen]);

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#0a0a0a]">
        <div
          aria-label="Loading"
          className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-teal-300"
          role="status"
        />
      </main>
    );
  }

  // Handle AI Breakdown simulation
  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiInput.trim() || isAiLoading) return;

    setIsAiLoading(true);
    setAiResults([]);
    setCheckedItems({});

    setTimeout(() => {
      const key =
        aiInput.toLowerCase().includes("analytics") ||
        aiInput.toLowerCase().includes("dashboard")
          ? "analytics"
          : "default";
      setAiResults(mockBreakdowns[key]);
      setIsAiLoading(false);
    }, 1200);
  };

  // Filter commands for palette
  const filteredCommands = mockCommands.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(paletteQuery.toLowerCase()) ||
      cmd.category.toLowerCase().includes(paletteQuery.toLowerCase())
  );

  const handleCommandSelect = (cmd: (typeof mockCommands)[0]) => {
    setPaletteFeedback(`Executing: "${cmd.label}"...`);
    setTimeout(() => {
      setIsPaletteOpen(false);
      setPaletteFeedback(null);
      if (cmd.keys === "S") {
        setIsShortcutsOpen(true);
      } else if (cmd.keys === "L") {
        navigate("/login");
      } else {
        navigate("/login");
      }
    }, 800);
  };

  const handlePaletteKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedCommandIndex((prev) =>
        prev < filteredCommands.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedCommandIndex((prev) =>
        prev > 0 ? prev - 1 : filteredCommands.length - 1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredCommands[selectedCommandIndex]) {
        handleCommandSelect(filteredCommands[selectedCommandIndex]);
      }
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#0a0a0a] font-sans text-text-primary selection:bg-accent/30 selection:text-white">
      {/* Background Glow Elements */}
      <div className="pointer-events-none absolute left-1/2 top-0 h-[600px] w-full max-w-7xl -translate-x-1/2 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-accent/15 via-transparent to-transparent opacity-70" />

      {/* Interactive Global Shortcut Floating Tag */}
      <div className="fixed bottom-6 right-6 z-40 hidden items-center gap-2 rounded-full border border-surface-border bg-elevated/80 px-4 py-2 text-[12px] text-text-secondary shadow-glow backdrop-blur-md hover:border-accent/40 hover:text-text-primary transition-all md:flex">
        <span>Press</span>
        <kbd className="rounded border border-surface-border bg-[#1a1a1a] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-primary">
          ?
        </kbd>
        <span>for shortcuts</span>
        <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse ml-1" />
      </div>

      {/* Navigation Header */}
      <nav className="mx-auto flex max-w-7xl items-center justify-between border-b border-border-subtle bg-bg-primary/40 px-6 py-4 backdrop-blur-md animate-fade-in">
        <div className="flex items-center gap-3">
          {/* Logo Icon */}
          <div className="flex h-8 w-8 items-center justify-center rounded-button bg-gradient-to-br from-accent to-[#7c3aed] text-white font-mono font-bold text-base shadow-[0_0_15px_rgba(139,92,246,0.4)]">
            D
          </div>
          <span className="font-mono text-logo text-text-primary tracking-wide">
            d-desk
          </span>
          <span className="hidden items-center gap-1.5 rounded-full border border-green-500/20 bg-green-500/5 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-green-400 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-green-400 animate-pulse" />
            v1.0.0 Live
          </span>
        </div>

        <div className="flex items-center gap-4">
          <button
            className="text-nav text-text-secondary hover:text-text-primary transition-colors"
            onClick={() => setIsShortcutsOpen(true)}
          >
            Shortcuts
          </button>
          <button
            className="btn-ghost px-4 py-1.5"
            onClick={() => navigate("/login")}
          >
            Log in
          </button>
          <button
            className="btn-primary px-4 py-1.5"
            onClick={() => navigate("/login?defaultMode=register")}
          >
            Sign up
          </button>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="mx-auto max-w-5xl px-6 pb-16 pt-20 text-center md:pb-24 md:pt-32">
        <div className="mx-auto mb-6 flex w-fit items-center gap-2 rounded-full border border-accent/20 bg-accent/5 px-3.5 py-1.5 text-xs font-medium text-accent animate-slide-up">
          <span>✨</span>
          <span>Automatic Epic to Ticket Breakdown Engine</span>
        </div>
        <h1
          className="bg-gradient-to-b from-text-primary via-text-primary to-accent bg-clip-text text-4xl font-semibold tracking-tight text-transparent sm:text-6xl md:leading-[1.15] animate-slide-up-large"
          style={{ animationDelay: "150ms", animationFillMode: "backwards" }}
        >
          A keyboard-first workspace. <br />
          <span className="text-white">Supercharged by AI.</span>
        </h1>
        <p
          className="mx-auto mt-6 max-w-2xl text-base leading-7 text-text-muted sm:text-lg animate-slide-up-large"
          style={{ animationDelay: "300ms", animationFillMode: "backwards" }}
        >
          D-Desk couples the hyper-productivity of keyboard-driven commands with
          intelligent task decomposition. Type an epic description, watch it
          split into acceptance-tested tickets, and organize them on a
          high-contrast dev board.
        </p>

        <div
          className="mt-10 flex flex-col justify-center gap-4 sm:flex-row animate-slide-up-large"
          style={{ animationDelay: "450ms", animationFillMode: "backwards" }}
        >
          <button
            className="btn-primary px-6 py-3 text-[14px]"
            onClick={() => navigate("/login")}
          >
            Get Started Free
          </button>
          <button
            className="btn-ghost px-6 py-3 text-[14px] flex items-center justify-center gap-2"
            onClick={() => {
              setIsPaletteOpen(true);
              setTimeout(() => paletteInputRef.current?.focus(), 150);
            }}
          >
            <span>Try Command Palette</span>
            <kbd className="rounded border border-surface-border bg-bg-primary px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
              ⌘K
            </kbd>
          </button>
        </div>
      </header>

      {/* Kanban Board CSS Mockup */}
      <section
        className="mx-auto max-w-7xl px-6 pb-20 md:pb-32 animate-slide-up-large"
        style={{ animationDelay: "600ms", animationFillMode: "backwards" }}
      >
        <div className="rounded-modal border border-elevated-border bg-elevated/50 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-sm">
          {/* Mock Window Controls */}
          <div className="mb-4 flex items-center justify-between border-b border-surface-border pb-3">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-red-500/20" />
              <span className="h-3 w-3 rounded-full bg-yellow-500/20" />
              <span className="h-3 w-3 rounded-full bg-green-500/20" />
              <span className="ml-2 font-mono text-[11px] text-text-tertiary">
                workspace / dev-desk
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] text-text-secondary">
              <span className="rounded bg-surface px-2 py-0.5 border border-surface-border">
                Board View
              </span>
              <span className="text-text-tertiary">/</span>
              <span className="text-text-tertiary hover:text-text-secondary cursor-pointer">
                List
              </span>
            </div>
          </div>

          {/* Kanban Columns */}
          <div className="grid gap-4 md:grid-cols-3">
            {/* Col 1: Todo */}
            <div className="rounded-card border border-surface-border bg-[#0d0d0d]/80 p-3">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-text-muted">
                  Todo
                </span>
                <span className="rounded-full bg-surface-border px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                  3
                </span>
              </div>
              <div className="space-y-2">
                <div className="rounded-card border border-surface-border bg-surface p-3 shadow-sm hover:translate-y-[-2px] transition-transform duration-200">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] text-text-tertiary">
                      T-102
                    </span>
                    <span className="priority-high text-[9px]">High</span>
                  </div>
                  <h4 className="mt-1 text-[13px] font-medium text-text-primary">
                    Integrate email verification service
                  </h4>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-text-tertiary">
                    <span className="rounded border border-surface-border bg-elevated px-1.5 py-0.5">
                      Auth
                    </span>
                    <span>Jun 05</span>
                  </div>
                </div>
                <div className="rounded-card border border-surface-border bg-surface p-3 shadow-sm hover:translate-y-[-2px] transition-transform duration-200">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] text-text-tertiary">
                      T-103
                    </span>
                    <span className="priority-medium text-[9px]">Medium</span>
                  </div>
                  <h4 className="mt-1 text-[13px] font-medium text-text-primary">
                    Design analytics widgets dashboard
                  </h4>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-text-tertiary">
                    <span className="rounded border border-surface-border bg-elevated px-1.5 py-0.5">
                      Design
                    </span>
                    <span>Jun 07</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Col 2: In Progress */}
            <div className="rounded-card border border-surface-border bg-[#0d0d0d]/80 p-3">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-text-muted">
                  In Progress
                </span>
                <span className="rounded-full bg-surface-border px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                  1
                </span>
              </div>
              <div className="space-y-2">
                <div className="rounded-card border border-accent/40 bg-surface p-3 shadow-glow-accent hover:translate-y-[-2px] transition-transform duration-200">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] text-accent">
                      T-101
                    </span>
                    <span className="priority-urgent text-[9px]">Urgent</span>
                  </div>
                  <h4 className="mt-1 text-[13px] font-medium text-text-primary">
                    ✨ AI Breakdown schema migration
                  </h4>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-text-muted">
                    Parsing AI response to structured prisma models with
                    validation schemas.
                  </p>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-text-tertiary">
                    <span className="rounded border border-accent/20 bg-accent/5 px-1.5 py-0.5 text-accent">
                      AI Core
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-accent animate-ping" />
                      Active
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Col 3: Done */}
            <div className="rounded-card border border-surface-border bg-[#0d0d0d]/80 p-3">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-text-muted">
                  Done
                </span>
                <span className="rounded-full bg-surface-border px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                  2
                </span>
              </div>
              <div className="space-y-2 opacity-70">
                <div className="rounded-card border border-surface-border bg-surface p-3 shadow-sm line-through decoration-text-tertiary">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] text-text-tertiary">
                      T-98
                    </span>
                    <span className="priority-low text-[9px]">Low</span>
                  </div>
                  <h4 className="mt-1 text-[13px] font-medium text-text-secondary">
                    Set up ESLint and Prettier formatting
                  </h4>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-text-tertiary">
                    <span className="rounded border border-surface-border bg-elevated px-1.5 py-0.5">
                      Repo
                    </span>
                    <span>Completed</span>
                  </div>
                </div>
                <div className="rounded-card border border-surface-border bg-surface p-3 shadow-sm line-through decoration-text-tertiary">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] text-text-tertiary">
                      T-95
                    </span>
                    <span className="priority-high text-[9px]">High</span>
                  </div>
                  <h4 className="mt-1 text-[13px] font-medium text-text-secondary">
                    Configure web socket notification triggers
                  </h4>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-text-tertiary">
                    <span className="rounded border border-surface-border bg-elevated px-1.5 py-0.5">
                      Core
                    </span>
                    <span>Completed</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Feature Sandbox #1: The AI Breakdown Playground */}
      <section className="mx-auto max-w-5xl px-6 pb-20 md:pb-32 overflow-hidden">
        <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
          <div className="animate-slide-in-left">
            <span className="text-xs font-semibold uppercase tracking-wider text-accent">
              Feature Sandbox
            </span>
            <h2 className="mt-3 text-3xl font-semibold leading-tight text-text-primary sm:text-4xl">
              Decompose complex ideas. <br />
              Instantly create tickets.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-text-muted">
              Stop spending hours drafting separate tickets and listing
              acceptance criteria. Type your high-level developer task into our
              sandbox tool on the right, and see how our breakdown engine
              instantly generates structured sub-tasks.
            </p>
            <ul className="mt-6 space-y-3.5 text-sm">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 text-accent">✓</span>
                <span className="text-text-muted">
                  <strong className="text-text-primary">
                    Zod-structured schema:
                  </strong>{" "}
                  Tickets are generated with complete titles, descriptions, and
                  priority tags.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 text-accent">✓</span>
                <span className="text-text-muted">
                  <strong className="text-text-primary">
                    Built-in Acceptance Criteria:
                  </strong>{" "}
                  Every ticket contains checkbox criteria to guide
                  implementation.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 text-accent">✓</span>
                <span className="text-text-muted">
                  <strong className="text-text-primary">Bulk creation:</strong>{" "}
                  Pick and choose which generated tickets to import to your
                  active board.
                </span>
              </li>
            </ul>
          </div>

          {/* Sandbox Widget */}
          <div className="rounded-modal border border-elevated-border bg-elevated/70 p-5 shadow-glow animate-slide-in-right">
            <div className="flex items-center gap-2 border-b border-surface-border pb-3.5">
              <span className="text-xs font-semibold uppercase tracking-widest text-accent">
                ✨ AI Breakdown Engine Sandbox
              </span>
            </div>

            <form className="mt-4 space-y-4" onSubmit={handleAiSubmit}>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                  High-Level Task Description
                </label>
                <textarea
                  className="mt-2 min-h-20 w-full resize-none bg-surface border border-surface-border text-text-primary rounded-button p-3 text-body"
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  placeholder="e.g., Build task breakdown dashboard with database integrations"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-text-secondary">
                <span>
                  Try searching: <em>"Add analytics"</em> or run default
                </span>
                <button
                  type="submit"
                  disabled={isAiLoading || !aiInput.trim()}
                  className="btn-primary px-4 py-2 font-medium"
                >
                  {isAiLoading ? "Decomposing..." : "✨ Breakdown Task"}
                </button>
              </div>
            </form>

            <div className="mt-6 space-y-3">
              {isAiLoading && (
                <div className="space-y-3">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="skeleton p-4 border border-surface-border animate-pulse"
                    >
                      <div className="h-4 w-1/3 rounded bg-skeleton-shimmer" />
                      <div className="mt-3 h-3 w-5/6 rounded bg-skeleton-shimmer" />
                      <div className="mt-2 h-3 w-4/6 rounded bg-skeleton-shimmer" />
                    </div>
                  ))}
                </div>
              )}

              {!isAiLoading && aiResults.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-text-secondary">
                    <span>Generated Sub-tickets</span>
                    <span className="text-accent">
                      {aiResults.length} Tickets ready
                    </span>
                  </div>
                  {aiResults.map((ticket, index) => (
                    <div
                      key={index}
                      className="rounded-card border border-surface-border bg-surface/50 p-4 hover:border-accent/30 transition-colors animate-slide-up"
                      style={{
                        animationDelay: `${index * 150}ms`,
                        animationFillMode: "backwards",
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            className="mt-1 h-3.5 w-3.5 accent-accent"
                            checked={checkedItems[`${index}-main`] || false}
                            onChange={(e) => {
                              setCheckedItems((prev) => ({
                                ...prev,
                                [`${index}-main`]: e.target.checked,
                                // Toggle all sub criteria too
                                ...ticket.acceptanceCriteria.reduce(
                                  (acc, _, cIdx) => ({
                                    ...acc,
                                    [`${index}-${cIdx}`]: e.target.checked,
                                  }),
                                  {}
                                ),
                              }));
                            }}
                          />
                          <div>
                            <h4 className="text-body font-medium text-text-primary leading-tight">
                              {ticket.title}
                            </h4>
                            <p className="mt-1.5 text-[12px] leading-relaxed text-text-muted">
                              {ticket.description}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`rounded-badge border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                            ticket.priority === "high"
                              ? "border-priority-high/40 bg-priority-high-bg text-priority-high"
                              : ticket.priority === "medium"
                                ? "border-priority-medium/40 bg-priority-medium-bg text-priority-medium"
                                : "border-priority-low/40 bg-priority-low-bg text-priority-low"
                          }`}
                        >
                          {ticket.priority}
                        </span>
                      </div>

                      {/* Acceptance Criteria Sub list */}
                      <div className="mt-3.5 pl-6 border-t border-surface-border/50 pt-2.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
                          Acceptance Criteria
                        </span>
                        <ul className="mt-1.5 space-y-1.5">
                          {ticket.acceptanceCriteria.map(
                            (criterion, cIndex) => (
                              <li
                                key={cIndex}
                                className="flex items-center gap-2 text-[12px]"
                              >
                                <input
                                  type="checkbox"
                                  className="h-3 w-3 accent-accent"
                                  checked={
                                    checkedItems[`${index}-${cIndex}`] || false
                                  }
                                  onChange={(e) => {
                                    setCheckedItems((prev) => ({
                                      ...prev,
                                      [`${index}-${cIndex}`]: e.target.checked,
                                    }));
                                  }}
                                />
                                <span
                                  className={
                                    checkedItems[`${index}-${cIndex}`]
                                      ? "text-text-tertiary line-through"
                                      : "text-text-muted"
                                  }
                                >
                                  {criterion}
                                </span>
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    </div>
                  ))}
                  <button
                    onClick={() => navigate("/login")}
                    className="w-full btn-primary py-2.5 font-medium rounded-button border border-accent/20 bg-accent hover:bg-accent-hover text-white text-[13px] animate-fade-in"
                  >
                    Import Selected Tickets to Board
                  </button>
                </div>
              )}

              {!isAiLoading && aiResults.length === 0 && (
                <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-surface-border py-12 text-center">
                  <span className="text-2xl">✨</span>
                  <p className="mt-2 text-xs text-text-secondary font-medium">
                    Type a feature description above and hit breakdown.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Feature Matrix / Cards Grid */}
      <section className="border-y border-border-subtle bg-surface/20 py-20 md:py-32">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-accent font-mono">
              Capabilities
            </span>
            <h2 className="mt-3 text-3xl font-semibold leading-tight text-text-primary sm:text-4xl">
              Engineered for developer productivity.
            </h2>
            <p className="mt-3 text-sm text-text-muted">
              Everything you need in a kanban board, stripped of bloated
              trackers and slow interfaces.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {/* Feature 1 */}
            <div className="card card-hover p-6 hover:translate-y-[-4px] transition-transform duration-300">
              <div className="flex h-10 w-10 items-center justify-center rounded-button bg-accent/10 border border-accent/20 text-accent">
                <span className="font-mono text-sm font-bold">⌘K</span>
              </div>
              <h3 className="mt-4 text-base font-medium text-text-primary">
                Keyboard First
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-text-muted">
                Navigate your entire board, trigger actions, filter tickets, and
                create items with instant hotkeys. No mouse required.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="card card-hover p-6 hover:translate-y-[-4px] transition-transform duration-300">
              <div className="flex h-10 w-10 items-center justify-center rounded-button bg-accent/10 border border-accent/20 text-accent">
                <span>✨</span>
              </div>
              <h3 className="mt-4 text-base font-medium text-text-primary">
                AI Task Breakdown
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-text-muted">
                Leverage Zod-validated structured generation to turn loose
                product drafts into detailed checklists and tasks instantly.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="card card-hover p-6 hover:translate-y-[-4px] transition-transform duration-300">
              <div className="flex h-10 w-10 items-center justify-center rounded-button bg-accent/10 border border-accent/20 text-accent">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                  />
                </svg>
              </div>
              <h3 className="mt-4 text-base font-medium text-text-primary">
                Project Chat Panel
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-text-muted">
                Discuss tickets, coordinate deploys, and chat with team members
                directly on the board with persistent web socket streams.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="card card-hover p-6 hover:translate-y-[-4px] transition-transform duration-300">
              <div className="flex h-10 w-10 items-center justify-center rounded-button bg-accent/10 border border-accent/20 text-accent">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                  />
                </svg>
              </div>
              <h3 className="mt-4 text-base font-medium text-text-primary">
                Real-time Push Sync
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-text-muted">
                Notifications and ticket updates push to your browser
                automatically. Co-authors update the columns in real time.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing / Open Source Callout */}
      <section className="mx-auto max-w-4xl px-6 py-20 text-center md:py-32">
        <div className="rounded-modal border border-elevated-border bg-gradient-to-br from-elevated to-[#0d0d0d] p-8 md:p-12 shadow-[0_0_40px_rgba(139,92,246,0.1)]">
          <h2 className="text-3xl font-semibold text-text-primary">
            100% Free & Open Source
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-text-muted">
            We believe developer tools should be open. Run D-Desk on your own
            server using Docker, deploy to Railway, or use our host for free.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-4 sm:flex-row">
            <button
              className="btn-primary px-6 py-2.5"
              onClick={() => navigate("/login?defaultMode=register")}
            >
              Start Tracking Now
            </button>
            <a
              href="https://github.com/karansaini46/d-desk"
              target="_blank"
              rel="noreferrer"
              className="btn-ghost px-6 py-2.5 flex items-center justify-center gap-2"
            >
              <span>View GitHub Repository</span>
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mx-auto max-w-7xl border-t border-border-subtle px-6 py-8 text-center text-xs text-text-tertiary">
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2 font-mono">
            <span className="font-bold text-accent">d-desk</span>
            <span>© {new Date().getFullYear()}</span>
          </div>
          <div className="flex gap-4">
            <button
              onClick={() => navigate("/login")}
              className="hover:text-text-secondary transition-colors"
            >
              App Dashboard
            </button>
            <button
              onClick={() => setIsShortcutsOpen(true)}
              className="hover:text-text-secondary transition-colors"
            >
              Command Keys
            </button>
            <a
              href="https://github.com/karansaini46/d-desk"
              target="_blank"
              rel="noreferrer"
              className="hover:text-text-secondary transition-colors"
            >
              Source Code
            </a>
          </div>
        </div>
      </footer>

      {/* Interactive Feature Sandbox #2: Command Palette Modal */}
      {isPaletteOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-4 pt-[15vh] backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-modal border border-elevated-border bg-elevated shadow-[0_0_50px_rgba(139,92,246,0.25)] animate-modal-in">
            <div className="relative border-b border-surface-border">
              <input
                ref={paletteInputRef}
                type="text"
                className="w-full border-none bg-transparent p-4 font-mono text-[13px] text-text-primary placeholder-text-tertiary"
                placeholder="Search commands (e.g. shortcuts, sign out...)"
                value={paletteQuery}
                onChange={(e) => {
                  setPaletteQuery(e.target.value);
                  setSelectedCommandIndex(0);
                }}
                onKeyDown={handlePaletteKeyDown}
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 rounded border border-surface-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-tertiary">
                ESC
              </span>
            </div>

            <div className="max-h-60 overflow-y-auto py-2">
              {filteredCommands.length > 0 ? (
                filteredCommands.map((cmd, index) => (
                  <div
                    key={cmd.keys}
                    onClick={() => handleCommandSelect(cmd)}
                    className={`flex items-center justify-between px-4 py-2.5 cursor-pointer transition-colors animate-slide-up ${
                      index === selectedCommandIndex
                        ? "bg-accent/15 text-text-primary border-l-2 border-accent"
                        : "text-text-secondary hover:bg-surface hover:text-text-primary border-l-2 border-transparent"
                    }`}
                    style={{
                      animationDelay: `${index * 50}ms`,
                      animationFillMode: "backwards",
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <span className="rounded bg-surface border border-surface-border px-1.5 py-0.5 font-mono text-[10px] text-text-tertiary">
                        {cmd.category}
                      </span>
                      <span className="text-[13px] font-medium">
                        {cmd.label}
                      </span>
                    </div>
                    <kbd className="font-mono text-[11px] font-bold text-text-tertiary">
                      {cmd.keys}
                    </kbd>
                  </div>
                ))
              ) : (
                <p className="px-4 py-8 text-center text-xs text-text-tertiary font-mono">
                  No matching commands found
                </p>
              )}
            </div>

            {paletteFeedback && (
              <div className="border-t border-surface-border bg-[#0d0d0d] px-4 py-2.5 text-xs text-accent font-medium flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-accent animate-ping" />
                {paletteFeedback}
              </div>
            )}

            <div className="border-t border-surface-border bg-surface/50 px-4 py-2 text-[11px] text-text-tertiary flex items-center justify-between font-mono">
              <span>Use ↑↓ keys to navigate, Enter to select</span>
              <span>Press Ctrl+K to close</span>
            </div>
          </div>
        </div>
      )}

      {/* Global Shortcuts Modal Component */}
      {isShortcutsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm overflow-hidden rounded-modal border border-elevated-border bg-elevated shadow-glow animate-modal-in">
            <div className="flex items-center justify-between border-b border-surface-border px-5 py-4">
              <h2 className="text-page-title font-medium text-text-primary flex items-center gap-2">
                <span>⌨</span>
                <span>Keyboard Shortcuts</span>
              </h2>
              <button
                onClick={() => setIsShortcutsOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-button border border-surface-border text-text-secondary hover:border-accent hover:text-text-primary"
              >
                ×
              </button>
            </div>
            <table className="w-full text-left">
              <tbody>
                {[
                  { keys: "?", action: "Toggle this shortcuts helper menu" },
                  {
                    keys: "Ctrl + K / ⌘K",
                    action: "Open simulated command palette",
                  },
                  { keys: "Escape", action: "Close modals and overlays" },
                  { keys: "N", action: "Navigate directly to register/app" },
                  { keys: "L", action: "Navigate to user log in screen" },
                ].map((shortcut) => (
                  <tr
                    className="border-b border-surface-border"
                    key={shortcut.keys}
                  >
                    <th className="px-5 py-3 font-mono text-[11px] font-semibold text-text-primary">
                      {shortcut.keys}
                    </th>
                    <td className="px-5 py-3 text-body text-text-secondary">
                      {shortcut.action}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="bg-surface/50 px-5 py-3 text-center text-[11px] text-text-tertiary font-mono">
              Keyboard focus active globally.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
