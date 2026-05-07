import { useState } from "react";
import type { Project } from "@/lib/api";
import { formatShortDate } from "@/components/format";

export function ProjectCard({
  isSaving,
  onOpen,
  onSaveDescription,
  project,
}: {
  isSaving: boolean;
  onOpen: (projectId: string) => void;
  onSaveDescription: (projectId: string, description: string) => void;
  project: Project;
}) {
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [description, setDescription] = useState(project.description ?? "");

  const saveDescription = () => {
    setIsEditingDescription(false);

    if (description.trim() !== (project.description ?? "")) {
      onSaveDescription(project.id, description.trim());
    }
  };

  return (
    <article className="project-card flex min-h-56 flex-col">
      <button
        className="text-left"
        onClick={() => onOpen(project.id)}
        type="button"
      >
        <h2 className="break-words text-lg font-medium text-text-primary">
          {project.name}
        </h2>
      </button>

      <div className="mt-3 min-h-16">
        {isEditingDescription ? (
          <textarea
            autoFocus
            className="min-h-16 w-full resize-none"
            disabled={isSaving}
            onBlur={saveDescription}
            onChange={(event) => setDescription(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                saveDescription();
              }

              if (event.key === "Escape") {
                setDescription(project.description ?? "");
                setIsEditingDescription(false);
              }
            }}
            value={description}
          />
        ) : (
          <button
            className="line-clamp-3 text-left text-body leading-6 text-text-muted hover:text-text-primary"
            onClick={() => {
              setDescription(project.description ?? "");
              setIsEditingDescription(true);
            }}
            type="button"
          >
            {project.description || "No description added."}
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-3 text-label text-text-secondary">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-text-tertiary" />
          {project.statusCounts.todo}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-priority-medium" />
          {project.statusCounts.inProgress}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-priority-low" />
          {project.statusCounts.done}
        </span>
      </div>

      <div className="mt-auto border-t border-surface-border pt-4">
        <div className="mb-2 flex items-center justify-between text-label text-text-secondary">
          <span>{project.ticketCount} tickets</span>
          <span>{project.progress}% done</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-bg-primary">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${project.progress}%` }}
          />
        </div>
        <p className="mt-3 font-mono text-[11px] text-text-tertiary">
          Last activity {formatShortDate(project.lastActivityAt)}
        </p>
      </div>
    </article>
  );
}
