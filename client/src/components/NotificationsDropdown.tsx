import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listNotificationsRequest,
  markNotificationsReadRequest,
  type Notification,
} from "@/lib/api";
import { ensureSocketConnection } from "@/lib/socket";
import { formatTimeAgo } from "@/components/format";

const notificationsQueryKey = ["notifications"] as const;

function upsertNotification(
  notifications: Notification[],
  notification: Notification
): Notification[] {
  const exists = notifications.some((item) => item.id === notification.id);

  if (exists) {
    return notifications.map((item) =>
      item.id === notification.id ? notification : item
    );
  }

  return [notification, ...notifications].slice(0, 30);
}

export function NotificationsDropdown() {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const notificationsQuery = useQuery({
    queryKey: notificationsQueryKey,
    queryFn: listNotificationsRequest,
  });
  const notifications = useMemo(
    () => notificationsQuery.data ?? [],
    [notificationsQuery.data]
  );
  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.readAt).length,
    [notifications]
  );
  const markReadMutation = useMutation({
    mutationFn: markNotificationsReadRequest,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationsQueryKey });
      const previousNotifications =
        queryClient.getQueryData<Notification[]>(notificationsQueryKey) ?? [];

      queryClient.setQueryData<Notification[]>(
        notificationsQueryKey,
        previousNotifications.map((notification) => ({
          ...notification,
          readAt: notification.readAt ?? new Date().toISOString(),
        }))
      );

      return { previousNotifications };
    },
    onError: (_error, _payload, context) => {
      if (context?.previousNotifications) {
        queryClient.setQueryData(
          notificationsQueryKey,
          context.previousNotifications
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
    },
  });

  useEffect(() => {
    const socket = ensureSocketConnection();

    if (!socket) {
      return;
    }

    const handleNotification = (payload: { notification: Notification }) => {
      queryClient.setQueryData<Notification[]>(
        notificationsQueryKey,
        (current = []) => upsertNotification(current, payload.notification)
      );
    };

    socket.on("notification:created", handleNotification);

    return () => {
      socket.off("notification:created", handleNotification);
    };
  }, [queryClient]);

  return (
    <div className="relative">
      <button
        aria-label="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-button border border-elevated-border text-text-secondary hover:border-accent hover:text-text-primary"
        onClick={() => setIsOpen((current) => !current)}
        type="button"
      >
        <svg
          aria-hidden="true"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-accent px-1 text-[10px] font-medium text-white">
            {unreadCount}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <div className="absolute right-0 top-11 z-40 w-[280px] overflow-hidden rounded-card border border-elevated-border bg-elevated shadow-glow">
          <div className="flex items-center justify-between border-b border-surface-border px-3 py-2">
            <span className="text-label uppercase text-text-secondary">
              Notifications
            </span>
            <button
              className="text-label text-accent disabled:text-text-tertiary"
              disabled={unreadCount === 0 || markReadMutation.isPending}
              onClick={() => markReadMutation.mutate()}
              type="button"
            >
              Mark all as read
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto py-1">
            {notifications.length > 0 ? (
              notifications.map((notification) => (
                <div
                  className={`border-l-2 px-3 py-3 ${
                    notification.readAt
                      ? "border-transparent"
                      : "border-[#8b5cf6]"
                  }`}
                  key={notification.id}
                >
                  <p className="text-body text-text-primary">
                    {notification.action}
                  </p>
                  <p className="mt-1 text-[12px] text-text-secondary">
                    {notification.projectName} -{" "}
                    {formatTimeAgo(notification.createdAt)}
                  </p>
                </div>
              ))
            ) : (
              <p className="px-3 py-8 text-center text-body text-[#3a3a3a]">
                No activity yet
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
