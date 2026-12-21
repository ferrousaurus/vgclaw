import {
  approveUser,
  getUserChatCaps,
  promoteUser,
  setUserChatCaps,
} from "#vgclaw/lib/admin/server.ts";
import { centsToDollars, DEFAULT_CHAT_CAPS, dollarsToCents } from "#vgclaw/lib/chats/caps.ts";
import { adminPendingUsersOptions } from "#vgclaw/lib/queries.ts";
import { queryKeyRoots, queryKeys } from "#vgclaw/lib/query-keys.ts";
import { Alert, Button, Loader, Modal, Stack, TextInput } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

/** Non-ok server outcomes for admin actions, carrying which cache to refresh. */
class AdminActionError extends Error {
  readonly outcome: "forbidden" | "not_found" | "ambiguous";
  name = "AdminActionError";

  constructor(message: string, outcome: "forbidden" | "not_found" | "ambiguous") {
    super(message);
    this.outcome = outcome;
  }
}

export default function AdminModal({ opened, onClose }: Readonly<AdminModalProps>) {
  const queryClient = useQueryClient();
  const approveUserFn = useServerFn(approveUser);
  const promoteUserFn = useServerFn(promoteUser);
  const getUserChatCapsFn = useServerFn(getUserChatCaps);
  const setUserChatCapsFn = useServerFn(setUserChatCaps);

  const [approveFeedback, setApproveFeedback] = useState<FeedbackState>(null);

  const [discordUsername, setDiscordUsername] = useState("");
  const [promoteFeedback, setPromoteFeedback] = useState<FeedbackState>(null);

  const [capsLookupUsername, setCapsLookupUsername] = useState("");
  const [capsFeedback, setCapsFeedback] = useState<FeedbackState>(null);
  const [capsTarget, setCapsTarget] = useState<{
    id: string;
    label: string;
    isDefault: boolean;
  } | null>(null);
  const [capsRateInput, setCapsRateInput] = useState("");
  const [capsSpendInput, setCapsSpendInput] = useState("");
  const [capsConcurrentInput, setCapsConcurrentInput] = useState("");

  const pendingUsersQuery = useQuery({
    ...adminPendingUsersOptions(),
    enabled: opened,
  });

  const approveMutation = useMutation({
    mutationFn: async ({ userId }: { userId: string; label: string }) => {
      const result = await approveUserFn({ data: { userId } });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to approve accounts.",
          "forbidden",
        );
      }

      throw new AdminActionError(
        "That account could not be found. It may have already been approved.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setApproveFeedback({
        kind: "success",
        message: `Approved ${variables.label}. They can now access teams and the AI advisor.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.adminPendingUsers() });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setApproveFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        } else if (error.outcome === "not_found") {
          await queryClient.invalidateQueries({ queryKey: queryKeys.adminPendingUsers() });
        }
        return;
      }

      setApproveFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to approve account. Please try again.",
      });
    },
  });

  const promoteMutation = useMutation({
    mutationFn: async ({ discordUsername }: { discordUsername: string }) => {
      const result = await promoteUserFn({ data: { discordUsername } });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to promote users.",
          "forbidden",
        );
      }

      if (result.status === "ambiguous") {
        throw new AdminActionError(
          "More than one account matched that Discord username. Verify the exact username before retrying.",
          "ambiguous",
        );
      }

      throw new AdminActionError(
        "No matching user was found. Make sure you entered their Discord username (not display name) and that they have signed in at least once.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setDiscordUsername("");
      setPromoteFeedback({
        kind: "success",
        message: `Promoted "${variables.discordUsername}" to admin. Any pending approval was also completed.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.adminPendingUsers() });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setPromoteFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setPromoteFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to promote user. Please try again.",
      });
    },
  });

  const loadCapsMutation = useMutation({
    mutationFn: async ({ discordUsername }: { discordUsername: string }) => {
      const result = await getUserChatCapsFn({ data: { discordUsername } });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to view chat caps.",
          "forbidden",
        );
      }

      if (result.status === "ambiguous") {
        throw new AdminActionError(
          "More than one account matched that Discord username. Verify the exact username before retrying.",
          "ambiguous",
        );
      }

      throw new AdminActionError(
        "No matching user was found. Make sure you entered their Discord username (not display name) and that they have signed in at least once.",
        "not_found",
      );
    },
    onSuccess: (result) => {
      setCapsFeedback(null);
      setCapsTarget({
        id: result.user.id,
        label: result.user.discordUsername ? `@${result.user.discordUsername}` : result.user.name,
        isDefault: result.isDefault,
      });
      setCapsRateInput(String(result.caps.ratePerMinute));
      setCapsSpendInput(centsToDollars(result.caps.dailySpendCapCents));
      setCapsConcurrentInput(String(result.caps.maxConcurrentStreams));
    },
    onError: async (error) => {
      setCapsTarget(null);

      if (error instanceof AdminActionError) {
        setCapsFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setCapsFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to load chat caps. Please try again.",
      });
    },
  });

  const saveCapsMutation = useMutation({
    mutationFn: async ({
      userId,
      ratePerMinute,
      dailySpendCapCents,
      maxConcurrentStreams,
    }: {
      userId: string;
      label: string;
      ratePerMinute: number;
      dailySpendCapCents: number;
      maxConcurrentStreams: number;
    }) => {
      const result = await setUserChatCapsFn({
        data: { userId, ratePerMinute, dailySpendCapCents, maxConcurrentStreams },
      });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to change chat caps.",
          "forbidden",
        );
      }

      throw new AdminActionError(
        "That account could not be found. Load their caps again and retry.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setCapsTarget((current) => (current === null ? current : { ...current, isDefault: false }));
      setCapsFeedback({
        kind: "success",
        message: `Saved chat caps for ${variables.label}. They take effect on that user's next chat request.`,
      });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setCapsFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setCapsFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to save chat caps. Please try again.",
      });
    },
  });

  const approvingUserId = approveMutation.isPending
    ? (approveMutation.variables?.userId ?? null)
    : null;
  const isPromoting = promoteMutation.isPending;
  const isLoadingCaps = loadCapsMutation.isPending;
  const isSavingCaps = saveCapsMutation.isPending;
  const isBusy =
    approveMutation.isPending || promoteMutation.isPending || isLoadingCaps || isSavingCaps;

  function handleClose() {
    if (isBusy) {
      return;
    }
    setApproveFeedback(null);
    setPromoteFeedback(null);
    setCapsFeedback(null);
    onClose();
  }

  function handleApprove(userId: string, label: string) {
    if (approveMutation.isPending) {
      return;
    }

    setApproveFeedback(null);
    approveMutation.mutate({ userId, label });
  }

  async function handlePromote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (promoteMutation.isPending) {
      return;
    }

    const trimmedUsername = discordUsername.trim();
    if (!trimmedUsername) {
      setPromoteFeedback({
        kind: "error",
        message: "Enter a Discord username before submitting.",
      });
      return;
    }

    setPromoteFeedback(null);
    promoteMutation.mutate({ discordUsername: trimmedUsername });
  }

  function handleLoadCaps(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoadingCaps) {
      return;
    }

    const trimmedUsername = capsLookupUsername.trim();
    if (!trimmedUsername) {
      setCapsFeedback({
        kind: "error",
        message: "Enter a Discord username before loading chat caps.",
      });
      return;
    }

    setCapsFeedback(null);
    loadCapsMutation.mutate({ discordUsername: trimmedUsername });
  }

  function handleSaveCaps(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSavingCaps || capsTarget === null) {
      return;
    }

    const ratePerMinute = Number(capsRateInput.trim());
    const maxConcurrentStreams = Number(capsConcurrentInput.trim());
    const dailySpendCapCents = dollarsToCents(capsSpendInput);

    if (!Number.isInteger(ratePerMinute) || ratePerMinute < 1) {
      setCapsFeedback({
        kind: "error",
        message: "Requests per minute must be a whole number of at least 1.",
      });
      return;
    }

    if (dailySpendCapCents === null) {
      setCapsFeedback({
        kind: "error",
        message: "Daily spend cap must be a dollar amount with at most two decimal places.",
      });
      return;
    }

    if (!Number.isInteger(maxConcurrentStreams) || maxConcurrentStreams < 1) {
      setCapsFeedback({
        kind: "error",
        message: "Concurrent streams must be a whole number of at least 1.",
      });
      return;
    }

    setCapsFeedback(null);
    saveCapsMutation.mutate({
      userId: capsTarget.id,
      label: capsTarget.label,
      ratePerMinute,
      dailySpendCapCents,
      maxConcurrentStreams,
    });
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
              <Loader size="xs" color="brand" />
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
                      onClick={() => handleApprove(pendingUser.id, displayLabel)}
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
                  if (promoteFeedback) {
                    setPromoteFeedback(null);
                  }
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

        <section className={classes.section} aria-labelledby="admin-chat-caps-heading">
          <div className={classes.sectionHeader}>
            <h2 id="admin-chat-caps-heading" className={classes.sectionTitle}>
              CHAT CAPS
            </h2>
          </div>

          <form onSubmit={(event) => handleLoadCaps(event)} aria-busy={isLoadingCaps}>
            <Stack gap="sm">
              <TextInput
                label="Discord username"
                placeholder="e.g. trainer_red"
                value={capsLookupUsername}
                onChange={(event) => {
                  setCapsLookupUsername(event.currentTarget.value);
                  if (capsFeedback) {
                    setCapsFeedback(null);
                  }
                }}
                disabled={isLoadingCaps || isSavingCaps}
                autoComplete="off"
                description="Use their exact Discord username, not their server or display name. They must have signed in to VGClaw at least once."
              />

              <p className={classes.helpText}>
                Defaults for a user with no override: {DEFAULT_CHAT_CAPS.ratePerMinute} requests per
                minute, ${centsToDollars(DEFAULT_CHAT_CAPS.dailySpendCapCents)} per day, and{" "}
                {DEFAULT_CHAT_CAPS.maxConcurrentStreams} concurrent streams. Admins have the same
                caps as any user.
              </p>

              <Button
                type="submit"
                variant="default"
                loading={isLoadingCaps}
                disabled={isLoadingCaps || isSavingCaps || capsLookupUsername.trim().length === 0}
              >
                {isLoadingCaps ? "LOADING CAPS..." : "LOAD CAPS"}
              </Button>
            </Stack>
          </form>

          {capsFeedback && (
            <Alert
              className={capsFeedback.kind === "success" ? classes.successAlert : undefined}
              role={capsFeedback.kind === "error" ? "alert" : "status"}
              aria-live={capsFeedback.kind === "error" ? "assertive" : "polite"}
            >
              {capsFeedback.message}
            </Alert>
          )}

          {capsTarget && (
            <form onSubmit={(event) => handleSaveCaps(event)} aria-busy={isSavingCaps}>
              <Stack gap="sm">
                <div className={classes.capsTarget}>
                  <span className={classes.userName}>{capsTarget.label}</span>
                  <span className={classes.userDiscord}>
                    {capsTarget.isDefault
                      ? "Using default caps (no override saved)"
                      : "Using custom caps"}
                  </span>
                </div>

                <div className={classes.capsFields}>
                  <TextInput
                    label="Requests per minute"
                    type="number"
                    min={1}
                    step={1}
                    value={capsRateInput}
                    onChange={(event) => {
                      setCapsRateInput(event.currentTarget.value);
                      if (capsFeedback) {
                        setCapsFeedback(null);
                      }
                    }}
                    disabled={isSavingCaps || isLoadingCaps}
                    autoComplete="off"
                  />
                  <TextInput
                    label="Daily spend cap (USD)"
                    inputMode="decimal"
                    placeholder="5.00"
                    value={capsSpendInput}
                    onChange={(event) => {
                      setCapsSpendInput(event.currentTarget.value);
                      if (capsFeedback) {
                        setCapsFeedback(null);
                      }
                    }}
                    disabled={isSavingCaps || isLoadingCaps}
                    autoComplete="off"
                  />
                  <TextInput
                    label="Concurrent streams"
                    type="number"
                    min={1}
                    step={1}
                    value={capsConcurrentInput}
                    onChange={(event) => {
                      setCapsConcurrentInput(event.currentTarget.value);
                      if (capsFeedback) {
                        setCapsFeedback(null);
                      }
                    }}
                    disabled={isSavingCaps || isLoadingCaps}
                    autoComplete="off"
                  />
                </div>

                <Button
                  type="submit"
                  loading={isSavingCaps}
                  disabled={isSavingCaps || isLoadingCaps}
                >
                  {isSavingCaps ? "SAVING..." : "SAVE CAPS"}
                </Button>
              </Stack>
            </form>
          )}
        </section>
      </Stack>
    </Modal>
  );
}
