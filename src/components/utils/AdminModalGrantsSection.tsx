import type { listChatModels, listGrantUsers, listUserGrants } from "#vgclaw/lib/admin/server.ts";
import { Alert, Button, Group, Loader } from "@mantine/core";
import type { AdminFeedback } from "./admin-modal-actions.ts";
import type { AdminGrantsTarget } from "./admin-model-actions.ts";
import classes from "./AdminModal.module.css";

type GrantUsersResult = Awaited<ReturnType<typeof listGrantUsers>>;
type ChatModelsResult = Awaited<ReturnType<typeof listChatModels>>;
type UserGrantsResult = Awaited<ReturnType<typeof listUserGrants>>;
type CatalogModel = Extract<ChatModelsResult, { status: "ok" }>["models"][number];
type GrantUser = Extract<GrantUsersResult, { status: "ok" }>["users"][number];

type AdminModalGrantsSectionProps = {
  isUsersPending: boolean;
  isUsersError: boolean;
  usersError: unknown;
  isUsersFetching: boolean;
  usersData: GrantUsersResult | undefined;
  modelsData: ChatModelsResult | undefined;
  target: AdminGrantsTarget | null;
  isGrantsPending: boolean;
  isGrantsError: boolean;
  grantsError: unknown;
  grantsData: UserGrantsResult | undefined;
  grantBusyModelId: string | null;
  feedback: AdminFeedback;
  onSelectUser: (userId: string, label: string) => void;
  onGrant: (modelId: string, modelLabel: string) => void;
  onRevoke: (modelId: string, modelLabel: string) => void;
  onRefreshUsers: () => void;
};

function GrantsFeedbackAlert({ feedback }: Readonly<{ feedback: AdminFeedback }>) {
  if (feedback === null) {
    return null;
  }

  return (
    <Alert
      className={feedback.kind === "success" ? classes.successAlert : undefined}
      role={feedback.kind === "error" ? "alert" : "status"}
      aria-live={feedback.kind === "error" ? "assertive" : "polite"}
    >
      {feedback.message}
    </Alert>
  );
}

function displayLabel(user: GrantUser): string {
  return user.discordUsername ? `@${user.discordUsername}` : user.name;
}

function UserRows({
  users,
  target,
  onSelectUser,
}: Readonly<{
  users: GrantUser[];
  target: AdminGrantsTarget | null;
  onSelectUser: AdminModalGrantsSectionProps["onSelectUser"];
}>) {
  return (
    <div className={classes.pendingList}>
      {users.map((user) => {
        const label = displayLabel(user);
        const isTarget = target?.id === user.id;

        return (
          <div key={user.id} className={classes.pendingRow}>
            <div className={classes.userInfo}>
              <span className={classes.userName}>{user.name}</span>
              <span className={classes.userDiscord}>
                {user.discordUsername
                  ? `Discord: @${user.discordUsername}`
                  : "Discord username unavailable"}
                {user.approved ? "" : " — pending approval"}
              </span>
            </div>
            <Button
              type="button"
              size="xs"
              variant={isTarget ? "filled" : "default"}
              disabled={isTarget}
              aria-pressed={isTarget}
              aria-label={`Select ${label} for model grants`}
              onClick={() => onSelectUser(user.id, label)}
            >
              {isTarget ? "SELECTED" : "SELECT"}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function GrantControl({
  model,
  isGranted,
  isBusy,
  onGrant,
  onRevoke,
}: Readonly<{
  model: CatalogModel;
  isGranted: boolean;
  isBusy: boolean;
  onGrant: AdminModalGrantsSectionProps["onGrant"];
  onRevoke: AdminModalGrantsSectionProps["onRevoke"];
}>) {
  if (model.status === "removed") {
    return <span className={classes.userDiscord}>removed</span>;
  }

  if (isGranted) {
    return (
      <Button
        type="button"
        size="xs"
        color="red"
        disabled={isBusy}
        onClick={() => onRevoke(model.id, model.displayName)}
      >
        REVOKE
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size="xs"
      disabled={isBusy}
      onClick={() => onGrant(model.id, model.displayName)}
    >
      GRANT
    </Button>
  );
}

function TargetGrants({
  models,
  grantedModelIds,
  grantBusyModelId,
  onGrant,
  onRevoke,
}: Readonly<{
  models: CatalogModel[];
  grantedModelIds: ReadonlySet<string>;
  grantBusyModelId: string | null;
  onGrant: AdminModalGrantsSectionProps["onGrant"];
  onRevoke: AdminModalGrantsSectionProps["onRevoke"];
}>) {
  return (
    <div className={classes.pendingList} aria-busy={grantBusyModelId !== null}>
      {models.map((model) => {
        const isGranted = grantedModelIds.has(model.id);
        const isBusy = grantBusyModelId !== null;

        return (
          <div key={model.id} className={classes.pendingRow}>
            <div className={classes.userInfo}>
              <span className={classes.userName}>{model.displayName}</span>
              <span className={classes.userDiscord}>
                {model.openrouterId} — {isGranted ? "GRANTED" : model.status.toUpperCase()}
              </span>
            </div>
            <GrantControl
              model={model}
              isGranted={isGranted}
              isBusy={isBusy}
              onGrant={onGrant}
              onRevoke={onRevoke}
            />
          </div>
        );
      })}
    </div>
  );
}

export default function AdminModalGrantsSection({
  isUsersPending,
  isUsersError,
  usersError,
  isUsersFetching,
  usersData,
  modelsData,
  target,
  isGrantsPending,
  isGrantsError,
  grantsError,
  grantsData,
  grantBusyModelId,
  feedback,
  onSelectUser,
  onGrant,
  onRevoke,
  onRefreshUsers,
}: Readonly<AdminModalGrantsSectionProps>) {
  const catalogModels = modelsData?.status === "ok" ? modelsData.models : [];
  const grantedModelIds = new Set(
    grantsData?.status === "ok" ? grantsData.grants.map((grant) => grant.modelId) : [],
  );

  function renderUsers() {
    if (isUsersPending) {
      return (
        <div className={classes.loadingState} role="status" aria-live="polite">
          <Loader size="xs" color="brand" />
          <span>Loading accounts...</span>
        </div>
      );
    }
    if (isUsersError) {
      return (
        <Alert role="alert" aria-live="assertive">
          {usersError instanceof Error
            ? usersError.message
            : "Unable to load accounts. Please try refreshing."}
        </Alert>
      );
    }
    if (usersData?.status === "forbidden") {
      return (
        <Alert role="alert" aria-live="assertive">
          You do not have admin permission to view accounts.
        </Alert>
      );
    }
    if (usersData?.status !== "ok") {
      return null;
    }
    return <UserRows users={usersData.users} target={target} onSelectUser={onSelectUser} />;
  }

  function renderTargetGrants() {
    if (target === null) {
      return (
        <div className={classes.emptyState} role="status">
          Select an account above to manage their model grants.
        </div>
      );
    }
    if (isGrantsPending) {
      return (
        <div className={classes.loadingState} role="status" aria-live="polite">
          <Loader size="xs" color="brand" />
          <span>Loading grants for {target.label}...</span>
        </div>
      );
    }
    if (isGrantsError) {
      return (
        <Alert role="alert" aria-live="assertive">
          {grantsError instanceof Error
            ? grantsError.message
            : "Unable to load that account's grants. Please try refreshing."}
        </Alert>
      );
    }
    if (grantsData?.status === "forbidden") {
      return (
        <Alert role="alert" aria-live="assertive">
          You do not have admin permission to view grants.
        </Alert>
      );
    }
    if (grantsData?.status === "not_found") {
      return (
        <Alert role="alert" aria-live="assertive">
          That account no longer exists. Select another one.
        </Alert>
      );
    }
    if (grantsData?.status !== "ok") {
      return null;
    }
    return (
      <TargetGrants
        models={catalogModels}
        grantedModelIds={grantedModelIds}
        grantBusyModelId={grantBusyModelId}
        onGrant={onGrant}
        onRevoke={onRevoke}
      />
    );
  }

  return (
    <section className={classes.section} aria-labelledby="admin-grants-heading">
      <div className={classes.sectionHeader}>
        <h2 id="admin-grants-heading" className={classes.sectionTitle}>
          MODEL GRANTS
        </h2>
        <Button
          type="button"
          variant="default"
          size="xs"
          loading={isUsersFetching}
          disabled={isUsersFetching}
          onClick={onRefreshUsers}
        >
          REFRESH
        </Button>
      </div>

      <GrantsFeedbackAlert feedback={feedback} />

      {renderUsers()}

      {target !== null && (
        <Group gap="xs" mt="xs">
          <span className={classes.userName}>Grants for {target.label}</span>
        </Group>
      )}
      {renderTargetGrants()}
    </section>
  );
}
