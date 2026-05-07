import { useEffect } from "react";

const shortcuts = [
  { keys: "N", action: "New ticket" },
  { keys: "Cmd/Ctrl + K", action: "Command palette" },
  { keys: "Escape", action: "Close panel or modal" },
  { keys: "Cmd/Ctrl + Enter", action: "Save editing state" },
  { keys: "/", action: "Focus board search" },
  { keys: "?", action: "Open shortcuts" },
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-modal border border-elevated-border bg-elevated shadow-glow">
        <div className="flex items-center justify-between border-b border-surface-border px-5 py-4">
          <h2 className="text-page-title font-medium text-text-primary">
            Shortcuts
          </h2>
          <button
            aria-label="Close shortcuts"
            className="flex h-8 w-8 items-center justify-center rounded-button border border-surface-border text-text-secondary hover:border-accent hover:text-text-primary"
            onClick={onClose}
            type="button"
          >
            x
          </button>
        </div>
        <table className="w-full text-left">
          <tbody>
            {shortcuts.map((shortcut) => (
              <tr
                className="border-b border-surface-border"
                key={shortcut.keys}
              >
                <th className="px-5 py-3 font-mono text-[12px] text-text-primary">
                  {shortcut.keys}
                </th>
                <td className="px-5 py-3 text-body text-text-secondary">
                  {shortcut.action}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
