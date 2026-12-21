import type { listPendingUsers } from "#vgclaw/lib/admin/server.ts";
import { Alert, Button, Loader } from "@mantine/core";
import type { AdminFeedback } from "./admin-modal-actions.ts";
import classes from "./AdminModal.module.css";

type PendingUsersResult = Awaited<ReturnType<typeof listPendingUsers>>;

type AdminModalPendingSectionProps = {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  pendingData: PendingUsersResult | undefined;
  approvingUserId: string | null;
  feedback: AdminFeedback;
  onApprove: (userId: string, label: string) => void;
  onRefresh: () => void;
};

export default function AdminModalPendingSection({
  isPending,
  isError,
  error,
  isFetching,
  pendingData,
  approvingUserId,
  feedback,
  onApprove,
  onRefresh,
}: Readonly<AdminModalPendingSectionProps>) {
  function renderPendingAccounts() {
    if (isPending) {
      return (
        <div className={classes.loadingState} role="status" aria-live="polite">
          <Loader size="xs" color="brand" />
          <span>Loading pending accounts...</span>
        </div>
      );
    }
    if (isError) {
      return (
        <Alert role="alert" aria-live="assertive">
          {error instanceof Error
            ? error.message
            : "Unable to load pending accounts. Please try refreshing."}
        </Alert>
      );
    }
    if (pendingData?.status === "forbidden") {
      return (
        <Alert role="alert" aria-live="assertive">
          You do not have admin permission to view pending accounts.
        </Alert>
      );
    }
    if (pendingData?.users.length === 0) {
      return (
        <div className={classes.emptyState} role="status">
          No pending accounts are waiting for approval.
        </div>
      );
    }
    return (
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
                onClick={() => onApprove(pendingUser.id, displayLabel)}
              >
                {isApprovingThis ? "APPROVING..." : "APPROVE"}
              </Button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section className={classes.section} aria-labelledby="admin-pending-heading">
      <div className={classes.sectionHeader}>
        <h2 id="admin-pending-heading" className={classes.sectionTitle}>
          PENDING ACCOUNTS
        </h2>
        <Button
          type="button"
          variant="default"
          size="xs"
          loading={isFetching}
          disabled={isFetching || approvingUserId !== null}
          onClick={onRefresh}
        >
          REFRESH
        </Button>
      </div>

      {feedback && (
        <Alert
          className={feedback.kind === "success" ? classes.successAlert : undefined}
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live={feedback.kind === "error" ? "assertive" : "polite"}
        >
          {feedback.message}
        </Alert>
      )}

      {renderPendingAccounts()}
    </section>
  );
}
