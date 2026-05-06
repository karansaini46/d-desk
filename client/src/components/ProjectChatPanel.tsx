import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  createProjectChatMessageRequest,
  listProjectChatMessagesRequest,
  type ProjectChatMessage,
} from "@/lib/api";
import { formatDateTime } from "@/components/format";
import { ensureSocketConnection } from "@/lib/socket";

type ProjectChatPanelProps = {
  projectId: string;
};

function getProjectChatQueryKey(projectId: string) {
  return ["project-chat", projectId] as const;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function upsertMessage(
  messages: ProjectChatMessage[],
  nextMessage: ProjectChatMessage
): ProjectChatMessage[] {
  if (messages.some((message) => message.id === nextMessage.id)) {
    return messages;
  }

  return [...messages, nextMessage];
}

export function ProjectChatPanel({ projectId }: ProjectChatPanelProps) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const queryKey = useMemo(
    () => getProjectChatQueryKey(projectId),
    [projectId]
  );
  const messagesQuery = useQuery({
    queryKey,
    queryFn: () => listProjectChatMessagesRequest(projectId),
    enabled: projectId.length > 0,
  });
  const messages = messagesQuery.data ?? [];
  const sendMutation = useMutation({
    mutationFn: createProjectChatMessageRequest,
    onSuccess: (createdMessage) => {
      queryClient.setQueryData<ProjectChatMessage[]>(queryKey, (current = []) =>
        upsertMessage(current, createdMessage)
      );
      setMessage("");
    },
  });

  useEffect(() => {
    const socket = ensureSocketConnection();

    if (!socket) {
      return;
    }

    const handleMessageCreated = (payload: {
      projectId: string;
      message: ProjectChatMessage;
    }) => {
      if (payload.projectId !== projectId) {
        return;
      }

      queryClient.setQueryData<ProjectChatMessage[]>(queryKey, (current = []) =>
        upsertMessage(current, payload.message)
      );
    };

    socket.on("chat:message-created", handleMessageCreated);

    return () => {
      socket.off("chat:message-created", handleMessageCreated);
    };
  }, [projectId, queryClient, queryKey]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages.length]);

  const handleSend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedMessage = message.trim();

    if (!trimmedMessage) {
      return;
    }

    sendMutation.mutate({
      message: trimmedMessage,
      projectId,
    });
  };

  return (
    <section className="card flex min-h-[22rem] flex-col overflow-hidden">
      <header className="border-b border-surface-border p-4">
        <h2 className="text-page-title font-medium text-text-primary">
          Project chat
        </h2>
      </header>

      <div
        className="flex max-h-80 flex-1 flex-col gap-3 overflow-y-auto p-4"
        ref={scrollRef}
      >
        {messagesQuery.isLoading ? (
          <div className="text-body text-text-muted">Loading messages...</div>
        ) : null}

        {messagesQuery.isError ? (
          <div className="rounded-card border border-red-500/40 bg-red-500/10 p-3 text-body text-red-100">
            {getErrorMessage(messagesQuery.error, "Unable to load messages.")}
          </div>
        ) : null}

        {!messagesQuery.isLoading &&
        !messagesQuery.isError &&
        messages.length === 0 ? (
          <div className="text-body text-text-muted">No messages yet.</div>
        ) : null}

        {messages.map((chatMessage) => (
          <article
            className="rounded-card border border-surface-border bg-elevated p-3"
            key={chatMessage.id}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 truncate text-body font-medium text-text-primary">
                {chatMessage.author.name}
              </p>
              <time className="shrink-0 text-label text-text-tertiary">
                {formatDateTime(chatMessage.createdAt)}
              </time>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-body leading-6 text-text-secondary">
              {chatMessage.message}
            </p>
          </article>
        ))}
      </div>

      <form
        className="flex flex-col gap-2 border-t border-surface-border p-4 sm:flex-row"
        onSubmit={handleSend}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <input
            maxLength={2000}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Message the project team..."
            value={message}
          />
        </label>
        <button
          className="btn-primary"
          disabled={sendMutation.isPending || !message.trim()}
          type="submit"
        >
          {sendMutation.isPending ? "Sending..." : "Send"}
        </button>
      </form>
    </section>
  );
}
