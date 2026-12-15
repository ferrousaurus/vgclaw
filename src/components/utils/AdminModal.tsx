import { approveUser, listPendingUsers, promoteUser } from "#vgclaw/lib/admin/server.ts";
import { Alert, Button, Loader, Modal, Stack, TextInput } from "@mantine/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import classes from "./AdminModal.module.css";

export type AdminModalProps = {
  opened: boolean;
  onClose: () => void;
};

type FeedbackState = {
  kind: "success" | "error";
  message: string;
} | null;

export default function AdminModal({ opened, onClose }: Readonly<AdminModalProps>) {
  const queryClient = useQueryClient();
  const listPendingUsersFn = useServerFn(listPendingUsers);
  const approveUserFn = useServerFn(approveUser);
  const promoteUserFn = useServerFn(promoteUser);

  const [approvingUserId, setApprovingUserId] = useState<string | null>(null);
  const [approveFeedback, setApproveFeedback] = useState<FeedbackState>(null);

  const [discordUsername, setDiscordUsername] = useState("");
  const [isPromoting, setIsPromoting] = useState(false);
  const [promoteFeedback, setPromoteFeedback] = useState<FeedbackState>(null);

  const isBusy = approvingUserId !== null || isPromoting;

  const pendingUsersQuery = useQuery({
    queryKey: ["admin", "pending-users"],
    queryFn: () => listPendingUsersFn(),
    enabled: opened,
  });

  function handleClose() {
    if (isBusy) return;
    setApproveFeedback(null);
    setPromoteFeedback(null);
    onClose();
  }

  async function handleApprove(userId: string, label: string) {
    if (approvingUserId !== null) return;

    setApproveFeedback(null);
    setApprovingUserId(userId);

    try {
      const result = await approveUserFn({ data: { userId } });

      if (result.status === "ok") {
        setApproveFeedback({
          kind: "success",
          message: `Approved ${label}. They can now access teams and the AI advisor.`,
        });
        await queryClient.invalidateQueries({ queryKey: ["admin", "pending-users"] });
        return;
      }

      if (result.status === "forbidden") {
        setApproveFeedback({
          kind: "error",
          message: "You do not have admin permission to approve accounts.",
        });
        await queryClient.invalidateQueries({ queryKey: ["account-status"] });
        return;
      }

      setApproveFeedback({
        kind: "error",
        message: "That account could not be found. It may have already been approved.",
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "pending-users"] });
    } catch (error) {
      setApproveFeedback({
        kind: "error",
        message:
          error instanceof Error ? error.message : "Unable to approve account. Please try again.",
      });
    } finally {
      setApprovingUserId(null);
    }
  }

  async function handlePromote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPromoting) return;

    const trimmedUsername = discordUsername.trim();
    if (!trimmedUsername) {
      setPromoteFeedback({
        kind: "error",
        message: "Enter a Discord username before submitting.",
      });
      return;
    }

    setPromoteFeedback(null);
    setIsPromoting(true);

    try {
      const result = await promoteUserFn({ data: { discordUsername: trimmedUsername } });

      if (result.status === "ok") {
        setDiscordUsername("");
        setPromoteFeedback({
          kind: "success",
          message: `Promoted "${trimmedUsername}" to admin. Any pending approval was also completed.`,
        });
        await queryClient.invalidateQueries({ queryKey: ["admin", "pending-users"] });
        return;
      }

      if (result.status === "forbidden") {
        setPromoteFeedback({
          kind: "error",
          message: "You do not have admin permission to promote users.",
        });
        await queryClient.invalidateQueries({ queryKey: ["account-status"] });
        return;
      }

      if (result.status === "ambiguous") {
        setPromoteFeedback({
          kind: "error",
          message:
            "More than one account matched that Discord username. Verify the exact username before retrying.",
        });
        return;
      }

      setPromoteFeedback({
        kind: "error",
        message:
          "No matching user was found. Make sure you entered their Discord username (not display name) and that they have signed in at least once.",
      });
    } catch (error) {
      setPromoteFeedback({
        kind: "error",
        message:
          error instanceof Error ? error.message : "Unable to promote user. Please try again.",
      });
    } finally {
      setIsPromoting(false);
    }
  }

  const pendingData = pendingUsersQuery.data;

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title="ADMIN CONTROLS"
      size="lg"
      centered
      closeOnClickOutside={!isBusy}
      closeOnEscape={!isBusy}
      withCloseButton={!isBusy}
    >
      <Stack gap="md">
        <section className={classes.section} aria-labelledby="admin-pending-heading">
          <div className={classes.sectionHeader}>
            <h2 id="admin-pending-heading" className={classes.sectionTitle}>
              PENDING ACCOUNTS
            </h2>
            <Button
              type="button"
              variant="default"
              size="xs"
              loading={pendingUsersQuery.isFetching}
              disabled={pendingUsersQuery.isFetching || approvingUserId !== null}
              onClick={() => void pendingUsersQuery.refetch()}
            >
              REFRESH
            </Button>
          </div>

          {approveFeedback && (
            <Alert
              className={approveFeedback.kind === "success" ? classes.successAlert : undefined}
              role={approveFeedback.kind === "error" ? "alert" : "status"}
              aria-live={approveFeedback.kind === "error" ? "assertive" : "polite"}
            >
              {approveFeedback.message}
            </Alert>
          )}

          {pendingUsersQuery.isPending ? (
            <div className={classes.loadingState} role="status" aria-live="polite">
              <Loader size="xs" color="emerald" />
              <span>Loading pending accounts...</span>
            </div>
          ) : pendingUsersQuery.isError ? (
            <Alert role="alert" aria-live="assertive">
              {pendingUsersQuery.error instanceof Error
                ? pendingUsersQuery.error.message
                : "Unable to load pending accounts. Please try refreshing."}
            </Alert>
          ) : pendingData?.status === "forbidden" ? (
            <Alert role="alert" aria-live="assertive">
              You do not have admin permission to view pending accounts.
            </Alert>
          ) : pendingData?.users.length === 0 ? (
            <div className={classes.emptyState} role="status">
              No pending accounts are waiting for approval.
            </div>
          ) : (
            <div className={classes.pendingList} aria-busy={approvingUserId !== null}>
              {pendingData?.users.map((pendingUser) => {
                const isApprovingThis = approvingUserId === pendingUser.id;
                const displayLabel = pendingUser.discordUsername
                  ? `@${pendingUser.discordUsername}`
                  : pendingUser.name;

                return (
                  <div key={pendingUser.id} className={classes.pendingRow}>
                    <div className={classes.userInfo}>
                      <span className={classes.userName}>{pendingUser.name}</span>
                      <span className={classes.userDiscord}>
                        {pendingUser.discordUsername
                          ? `Discord: @${pendingUser.discordUsername}`
                          : "Discord username unavailable"}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      aria-label={`Approve ${displayLabel}`}
                      loading={isApprovingThis}
                      disabled={approvingUserId !== null}
                      onClick={() => void handleApprove(pendingUser.id, displayLabel)}
                    >
                      {isApprovingThis ? "APPROVING..." : "APPROVE"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className={classes.section} aria-labelledby="admin-promote-heading">
          <div className={classes.sectionHeader}>
            <h2 id="admin-promote-heading" className={classes.sectionTitle}>
              PROMOTE TO ADMIN
            </h2>
          </div>

          <form onSubmit={(event) => void handlePromote(event)} aria-busy={isPromoting}>
            <Stack gap="sm">
              <TextInput
                label="Discord username"
                placeholder="e.g. trainer_red"
                value={discordUsername}
                onChange={(event) => {
                  setDiscordUsername(event.currentTarget.value);
                  if (promoteFeedback) setPromoteFeedback(null);
                }}
                disabled={isPromoting}
                autoComplete="off"
                description="Use their exact Discord username, not their server or display name. They must have signed in to VGClaw at least once."
              />

              <p className={classes.helpText}>
                Promoting a user grants admin access and also approves their account if it is still
                pending.
              </p>

              {promoteFeedback && (
                <Alert
                  className={promoteFeedback.kind === "success" ? classes.successAlert : undefined}
                  role={promoteFeedback.kind === "error" ? "alert" : "status"}
                  aria-live={promoteFeedback.kind === "error" ? "assertive" : "polite"}
                >
                  {promoteFeedback.message}
                </Alert>
              )}

              <Button
                type="submit"
                loading={isPromoting}
                disabled={isPromoting || discordUsername.trim().length === 0}
              >
                {isPromoting ? "PROMOTING..." : "PROMOTE TO ADMIN"}
              </Button>
            </Stack>
          </form>
        </section>
      </Stack>
    </Modal>
  );
}
