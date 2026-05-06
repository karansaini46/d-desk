import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import {
  cancelProjectInvitationRequest,
  createProjectInvitationRequest,
  getProjectTeamRequest,
  removeProjectMemberRequest,
  type ProjectTeam,
} from "@/lib/api";
import { formatDateTime } from "@/components/format";
import { getSocket } from "@/lib/socket";

type ProjectTeamModalProps = {
  isOwner: boolean;
  onClose: () => void;
  projectId: string;
};

function getProjectTeamQueryKey(projectId: string) {
  return ["project-team", projectId] as const;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function ProjectTeamModal({
  isOwner,
  onClose,
  projectId,
}: ProjectTeamModalProps) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle"
  );
  const queryKey = useMemo(
    () => getProjectTeamQueryKey(projectId),
    [projectId]
  );
  const teamQuery = useQuery({
    queryKey,
    queryFn: () => getProjectTeamRequest(projectId),
    enabled: projectId.length > 0,
  });
  const team = teamQuery.data;

  useEffect(() => {
    const socket = getSocket();

    if (!socket) {
      return;
    }

    const handleTeamUpdated = (payload: {
      projectId: string;
      team: ProjectTeam;
    }) => {
      if (payload.projectId !== projectId) {
        return;
      }

      queryClient.setQueryData(queryKey, payload.team);
    };

    socket.on("project:team-updated", handleTeamUpdated);

    return () => {
      socket.off("project:team-updated", handleTeamUpdated);
    };
  }, [projectId, queryClient, queryKey]);

  const inviteMutation = useMutation({
    mutationFn: createProjectInvitationRequest,
    onSuccess: (result) => {
      setInviteUrl(result.inviteUrl);
      setCopyState("idle");
      setEmail("");
      queryClient.setQueryData<ProjectTeam>(queryKey, (current) =>
        current
          ? {
              ...current,
              invitations: [
                result.invitation,
                ...current.invitations.filter(
                  (invitation) => invitation.id !== result.invitation.id
                ),
              ],
            }
          : current
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const cancelInvitationMutation = useMutation({
    mutationFn: cancelProjectInvitationRequest,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  });
  const removeMemberMutation = useMutation({
    mutationFn: removeProjectMemberRequest,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  });

  const handleInvite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      return;
    }

    inviteMutation.mutate({ email: trimmedEmail, projectId });
  };

  const copyInviteUrl = async () => {
    if (!inviteUrl) {
      return;
    }

    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content max-h-[90vh] overflow-hidden">
        <header className="flex items-start justify-between gap-4 border-b border-surface-border p-5">
          <div>
            <h2 className="text-page-title font-medium text-text-primary">
              Team
            </h2>
            <p className="mt-1 text-body text-text-secondary">
              Manage project access and invite links.
            </p>
          </div>
          <button className="btn-ghost px-3" onClick={onClose} type="button">
            Close
          </button>
        </header>

        <div className="max-h-[calc(90vh-6rem)] space-y-5 overflow-y-auto p-5">
          {teamQuery.isLoading ? (
            <div className="card p-4 text-body text-text-muted">
              Loading team...
            </div>
          ) : null}

          {teamQuery.isError ? (
            <div className="rounded-card border border-red-500/40 bg-red-500/10 p-4 text-body text-red-100">
              {getErrorMessage(teamQuery.error, "Unable to load team.")}
            </div>
          ) : null}

          {isOwner ? (
            <form className="space-y-3" onSubmit={handleInvite}>
              <label className="block">
                <span className="text-label uppercase tracking-[0.08em] text-text-secondary">
                  Invite by email
                </span>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    className="min-w-0 flex-1"
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="teammate@example.com"
                    type="email"
                    value={email}
                  />
                  <button
                    className="btn-primary"
                    disabled={inviteMutation.isPending}
                    type="submit"
                  >
                    {inviteMutation.isPending ? "Creating..." : "Invite"}
                  </button>
                </div>
              </label>
              {inviteMutation.isError ? (
                <div className="rounded-card border border-red-500/40 bg-red-500/10 p-3 text-body text-red-100">
                  {getErrorMessage(inviteMutation.error, "Unable to invite.")}
                </div>
              ) : null}
              {inviteUrl ? (
                <div className="rounded-card border border-accent/30 bg-accent/10 p-3">
                  <p className="text-label uppercase tracking-[0.08em] text-accent">
                    Invite link
                  </p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      className="min-w-0 flex-1"
                      readOnly
                      value={inviteUrl}
                    />
                    <button
                      className="btn-ghost"
                      onClick={copyInviteUrl}
                      type="button"
                    >
                      {copyState === "copied"
                        ? "Copied"
                        : copyState === "failed"
                          ? "Copy failed"
                          : "Copy"}
                    </button>
                  </div>
                </div>
              ) : null}
            </form>
          ) : null}

          {team ? (
            <div className="space-y-4">
              <section>
                <h3 className="text-section-header uppercase text-text-secondary">
                  Members
                </h3>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between gap-3 rounded-card border border-surface-border bg-surface p-3">
                    <div className="min-w-0">
                      <p className="truncate text-body font-medium text-text-primary">
                        {team.owner.name}
                      </p>
                      <p className="truncate text-label text-text-tertiary">
                        {team.owner.email}
                      </p>
                    </div>
                    <span className="rounded-badge bg-accent/10 px-2 py-1 text-label uppercase text-accent">
                      Owner
                    </span>
                  </div>
                  {team.members.map((member) => (
                    <div
                      className="flex items-center justify-between gap-3 rounded-card border border-surface-border bg-surface p-3"
                      key={member.id}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-body font-medium text-text-primary">
                          {member.user.name}
                        </p>
                        <p className="truncate text-label text-text-tertiary">
                          {member.user.email}
                        </p>
                      </div>
                      {isOwner ? (
                        <button
                          className="btn-ghost px-3 py-1.5"
                          disabled={removeMemberMutation.isPending}
                          onClick={() =>
                            removeMemberMutation.mutate({
                              memberId: member.id,
                              projectId,
                            })
                          }
                          type="button"
                        >
                          Remove
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>

              {isOwner ? (
                <section>
                  <h3 className="text-section-header uppercase text-text-secondary">
                    Pending
                  </h3>
                  <div className="mt-3 space-y-2">
                    {team.invitations.length === 0 ? (
                      <div className="rounded-card border border-surface-border bg-surface p-3 text-body text-text-muted">
                        No pending invitations.
                      </div>
                    ) : (
                      team.invitations.map((invitation) => (
                        <div
                          className="flex items-center justify-between gap-3 rounded-card border border-surface-border bg-surface p-3"
                          key={invitation.id}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-body font-medium text-text-primary">
                              {invitation.email}
                            </p>
                            <p className="truncate text-label text-text-tertiary">
                              Expires {formatDateTime(invitation.expiresAt)}
                            </p>
                          </div>
                          <button
                            className="btn-ghost px-3 py-1.5"
                            disabled={cancelInvitationMutation.isPending}
                            onClick={() =>
                              cancelInvitationMutation.mutate({
                                invitationId: invitation.id,
                                projectId,
                              })
                            }
                            type="button"
                          >
                            Cancel
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
