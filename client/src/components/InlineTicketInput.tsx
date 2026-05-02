import { useEffect, useRef, useState } from "react";

export function InlineTicketInput({
  disabled = false,
  error,
  onCancel,
  onCreate,
}: {
  disabled?: boolean;
  error?: string | null;
  onCancel: () => void;
  onCreate: (title: string) => void;
}) {
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="rounded-card border border-accent/40 bg-elevated p-2 shadow-glow-focus">
      <input
        className="w-full border-surface-border bg-surface px-3 py-2 text-body font-medium"
        disabled={disabled}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
            return;
          }

          if (event.key === "Enter") {
            event.preventDefault();
            const trimmedTitle = title.trim();

            if (trimmedTitle) {
              onCreate(trimmedTitle);
            }
          }
        }}
        placeholder="Ticket title..."
        ref={inputRef}
        value={title}
      />
      {error ? (
        <p className="mt-2 text-label normal-case tracking-normal text-red-200">
          {error}
        </p>
      ) : null}
    </div>
  );
}
