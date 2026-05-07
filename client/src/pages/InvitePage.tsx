import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { acceptInviteRequest } from "@/lib/api";

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function InvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const acceptMutation = useMutation({
    mutationFn: acceptInviteRequest,
    onSuccess: (result) => {
      navigate(`/projects/${result.project.id}/board`, { replace: true });
    },
  });

  useEffect(() => {
    if (!token || acceptMutation.isPending || acceptMutation.isSuccess) {
      return;
    }

    acceptMutation.mutate(token);
  }, [acceptMutation, token]);

  return (
    <main className="grid min-h-screen place-items-center bg-bg-primary px-5 py-10 text-text-primary">
      <section className="w-full max-w-md rounded-modal border border-elevated-border bg-elevated p-6">
        <p className="text-section-header uppercase text-accent">
          Project invite
        </p>
        <h1 className="mt-3 text-page-title font-semibold">
          {acceptMutation.isError
            ? "Unable to accept invite"
            : "Joining project..."}
        </h1>
        <p className="mt-3 text-body leading-6 text-text-secondary">
          {acceptMutation.isError
            ? getErrorMessage(
                acceptMutation.error,
                "The invite could not be accepted."
              )
            : "Your invite is being verified."}
        </p>
        {acceptMutation.isError ? (
          <Link className="btn-primary mt-5 inline-flex" to="/dashboard">
            Dashboard
          </Link>
        ) : null}
      </section>
    </main>
  );
}
