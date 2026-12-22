import { authClient } from "#vgclaw/lib/auth-client.ts";
import { accountStatusOptions } from "#vgclaw/lib/queries.ts";
import { queryKeyRoots } from "#vgclaw/lib/query-keys.ts";
import common from "#vgclaw/styles/UiCommon.module.css";
import {
  Alert,
  AppShell,
  Button,
  ColorSchemeScript,
  Group,
  Loader,
  mantineHtmlProps,
  Paper,
  Stack,
  Text,
} from "@mantine/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useLoaderData,
  useLocation,
} from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import AppHeader from "./AppHeader.tsx";
import Providers from "./Providers.tsx";

function getAccountStatusTitle(isPendingApproval: boolean, isCheckingInitial: boolean): string {
  if (isPendingApproval) {
    return "PENDING ADMIN APPROVAL";
  }
  if (isCheckingInitial) {
    return "CHECKING ACCOUNT STATUS";
  }
  return "ACCOUNT STATUS UNAVAILABLE";
}

type AccountStatusBodyProps = {
  isCheckingInitial: boolean;
  isPendingApproval: boolean;
  discordUsername: string | null | undefined;
  errorMessage: string;
  isError: boolean;
  isFetching: boolean;
  onRefetch: () => void;
};

function AccountStatusBody({
  isCheckingInitial,
  isPendingApproval,
  discordUsername,
  errorMessage,
  isError,
  isFetching,
  onRefetch,
}: Readonly<AccountStatusBodyProps>) {
  if (isCheckingInitial) {
    return (
      <Group gap="sm" role="status" aria-live="polite">
        <Loader size="xs" color="brand" />
        <Text size="md" style={{ color: "var(--ui-ink)" }}>
          Verifying your account approval status...
        </Text>
      </Group>
    );
  }
  if (isPendingApproval) {
    return (
      <Stack gap="md">
        <Text size="md" style={{ color: "var(--ui-ink)", lineHeight: 1.4 }}>
          Your account is signed in, but an admin must approve it before you can access Teams or the
          AI Advisor.
        </Text>

        {discordUsername && (
          <Text size="sm" style={{ color: "var(--ui-ink-muted)" }}>
            Signed in as Discord user <strong>@{discordUsername}</strong>.
          </Text>
        )}

        <Group gap="sm">
          <Button type="button" loading={isFetching} disabled={isFetching} onClick={onRefetch}>
            {isFetching ? "CHECKING STATUS..." : "REFRESH STATUS"}
          </Button>

          <Button component={Link} to="/" variant="default">
            RETURN HOME
          </Button>
        </Group>
      </Stack>
    );
  }
  return (
    <Stack gap="md">
      <Alert role="alert" aria-live="assertive">
        {isError ? errorMessage : "Your account status could not be confirmed. Please retry."}
      </Alert>

      <Group gap="sm">
        <Button type="button" loading={isFetching} disabled={isFetching} onClick={onRefetch}>
          {isFetching ? "RETRYING..." : "RETRY"}
        </Button>

        <Button component={Link} to="/" variant="default">
          RETURN HOME
        </Button>
      </Group>
    </Stack>
  );
}

function ProtectedOutlet() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { data: session, isPending: isSessionPending } = authClient.useSession();
  const queryClient = useQueryClient();

  const user = session?.user ?? null;
  const userId = user?.id ?? null;
  const isPublicLanding = pathname === "/";

  const accountStatusQuery = useQuery({
    ...accountStatusOptions(userId),
    enabled: !isSessionPending && user !== null,
  });

  // Account transition (sign-in, sign-out, or switch): drop the previous
  // account's cached private data so it can never surface for the next one.
  // The first RESOLVED session observation only sets the baseline — the
  // initial pending → resolved change must not wipe SSR-hydrated or
  // just-started queries for the newly resolved user.
  const lastResolvedUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (isSessionPending) {
      return;
    }

    const previous = lastResolvedUserIdRef.current;
    lastResolvedUserIdRef.current = userId;
    if (previous === undefined || previous === userId) {
      return;
    }

    queryClient.removeQueries({ queryKey: queryKeyRoots.accountStatus });
    queryClient.removeQueries({ queryKey: queryKeyRoots.admin });
    queryClient.removeQueries({ queryKey: queryKeyRoots.chatModels });
    queryClient.removeQueries({ queryKey: queryKeyRoots.themePreference });
    queryClient.removeQueries({ queryKey: queryKeyRoots.teams });
  }, [userId, isSessionPending, queryClient]);

  if (isPublicLanding || user === null) {
    return <Outlet />;
  }

  const isApproved = accountStatusQuery.isSuccess && accountStatusQuery.data.status === "approved";

  if (isApproved) {
    return <Outlet />;
  }

  const isPendingApproval =
    !accountStatusQuery.isError &&
    accountStatusQuery.isSuccess &&
    accountStatusQuery.data.status === "pending";

  const isCheckingInitial = accountStatusQuery.isPending && !accountStatusQuery.isError;
  const discordUsername = isPendingApproval ? accountStatusQuery.data.discordUsername : null;
  const errorMessage =
    accountStatusQuery.error instanceof Error
      ? accountStatusQuery.error.message
      : "Unable to verify your account status right now. Please try again.";

  return (
    <div className={`${common.stage} ${common.stageCentered}`}>
      <div className={common.frame} style={{ maxWidth: 560 }}>
        <div className={common.topBar}>
          <h1 className={common.topBarTitle}>
            <span className={common.topBarEmblem} aria-hidden="true" />
            <span>{getAccountStatusTitle(isPendingApproval, isCheckingInitial)}</span>
          </h1>
        </div>

        <Paper
          p="md"
          style={{
            backgroundColor: "var(--ui-paper)",
            border: "2px solid var(--ui-border-frame)",
            boxShadow: "var(--ui-bevel-paper)",
            color: "var(--ui-ink)",
          }}
        >
          <AccountStatusBody
            isCheckingInitial={isCheckingInitial}
            isPendingApproval={isPendingApproval}
            discordUsername={discordUsername}
            errorMessage={errorMessage}
            isError={accountStatusQuery.isError}
            isFetching={accountStatusQuery.isFetching}
            onRefetch={() => void accountStatusQuery.refetch()}
          />
        </Paper>
      </div>
    </div>
  );
}

export default function RootComponent() {
  const loaderData = useLoaderData({ from: "__root__" });
  return (
    <html lang="en" {...mantineHtmlProps} data-theme={loaderData.theme}>
      <head>
        <HeadContent />
        <ColorSchemeScript />
      </head>
      <body>
        <Providers initialTheme={loaderData.theme}>
          <AppShell header={{ height: 56 }} padding={0}>
            <AppShell.Header>
              <AppHeader />
            </AppShell.Header>
            <AppShell.Main>
              <ProtectedOutlet />
            </AppShell.Main>
          </AppShell>
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}
