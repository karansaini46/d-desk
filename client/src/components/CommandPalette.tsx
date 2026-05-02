import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  listProjectsRequest,
  listWorkspaceTicketsRequest,
  type Project,
  type Ticket,
} from "@/lib/api";

type PaletteItem = {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  onSelect: () => void;
};

export function CommandPalette({
  onCreateProject,
  onCreateTicket,
}: {
  onCreateProject?: () => void;
  onCreateTicket?: () => void;
}) {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: listProjectsRequest,
    enabled: isOpen,
  });
  const ticketsQuery = useQuery({
    queryKey: ["workspace-tickets"],
    queryFn: listWorkspaceTicketsRequest,
    enabled: isOpen,
  });
  const projects = useMemo(
    () => projectsQuery.data ?? [],
    [projectsQuery.data]
  );
  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen((current) => {
          const nextOpen = !current;

          if (nextOpen) {
            setActiveIndex(0);
          }

          return nextOpen;
        });
      }

      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [isOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    const search = query.trim().toLowerCase();
    const firstProject = projects[0];
    const quickActions: PaletteItem[] = [
      {
        id: "create-project",
        icon: "+",
        title: "Create new project",
        subtitle: "Start a project",
        onSelect: () => {
          setIsOpen(false);
          if (onCreateProject) {
            onCreateProject();
          } else {
            navigate("/dashboard?newProject=1");
          }
        },
      },
      {
        id: "create-ticket",
        icon: "+",
        title: "Create new ticket",
        subtitle: "Add to Todo",
        onSelect: () => {
          setIsOpen(false);
          if (onCreateTicket) {
            onCreateTicket();
          } else if (firstProject) {
            navigate(`/projects/${firstProject.id}/board?newTicket=1`);
          }
        },
      },
      {
        id: "go-board",
        icon: "#",
        title: "Go to board",
        subtitle: firstProject?.name ?? "No projects",
        onSelect: () => {
          setIsOpen(false);
          if (firstProject) {
            navigate(`/projects/${firstProject.id}/board`);
          }
        },
      },
      {
        id: "toggle-theme",
        icon: "*",
        title: "Toggle theme",
        subtitle: "Switch display mode",
        onSelect: () => {
          document.documentElement.classList.toggle("theme-muted");
          setIsOpen(false);
        },
      },
    ];
    const projectItems = projects.map((project: Project) => ({
      id: `project-${project.id}`,
      icon: "P",
      title: project.name,
      subtitle: "Project",
      onSelect: () => {
        setIsOpen(false);
        navigate(`/projects/${project.id}/board`);
      },
    }));
    const ticketItems = tickets.map((ticket: Ticket) => ({
      id: `ticket-${ticket.id}`,
      icon: "T",
      title: ticket.title,
      subtitle: ticket.projectName ?? "Ticket",
      onSelect: () => {
        setIsOpen(false);
        navigate(`/projects/${ticket.projectId}/board?ticket=${ticket.id}`);
      },
    }));
    const allItems = [...quickActions, ...projectItems, ...ticketItems];

    if (!search) {
      return allItems;
    }

    return allItems.filter((item) => {
      return (
        item.title.toLowerCase().includes(search) ||
        item.subtitle.toLowerCase().includes(search)
      );
    });
  }, [navigate, onCreateProject, onCreateTicket, projects, query, tickets]);

  if (!isOpen) {
    return null;
  }

  const activeItem = items[activeIndex];

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/60 px-4 pt-[15vh] backdrop-blur-sm">
      <div
        className="w-full max-w-xl overflow-hidden rounded-modal border border-[#2a2a2a] bg-[#161616] shadow-glow"
        role="dialog"
      >
        <input
          className="w-full rounded-none border-0 border-b border-surface-border bg-transparent px-4 py-4 text-body text-text-primary focus:shadow-none"
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((current) =>
                items.length === 0 ? 0 : (current + 1) % items.length
              );
            }

            if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((current) =>
                items.length === 0
                  ? 0
                  : (current - 1 + items.length) % items.length
              );
            }

            if (event.key === "Enter" && activeItem) {
              event.preventDefault();
              activeItem.onSelect();
            }
          }}
          placeholder="Search projects, tickets, actions..."
          ref={inputRef}
          value={query}
        />
        <div className="max-h-96 overflow-y-auto p-2">
          {items.length > 0 ? (
            items.map((item, index) => (
              <button
                className={`flex w-full items-center gap-3 rounded-button px-3 py-3 text-left ${
                  index === activeIndex ? "bg-surface" : "hover:bg-surface"
                }`}
                key={item.id}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={item.onSelect}
                type="button"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-button border border-surface-border bg-bg-primary font-mono text-[12px] text-text-secondary">
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-body font-medium text-text-primary">
                    {item.title}
                  </span>
                  <span className="block truncate text-[12px] text-text-secondary">
                    {item.subtitle}
                  </span>
                </span>
              </button>
            ))
          ) : (
            <p className="px-3 py-8 text-center text-body text-[#6b6b6b]">
              No results for {query}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
