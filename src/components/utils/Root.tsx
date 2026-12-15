import { getAccountStatus } from "#vgclaw/lib/admin/server.ts";
import { authClient } from "#vgclaw/lib/auth-client.ts";
import common from "#vgclaw/styles/EmeraldCommon.module.css";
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
import { useQuery } from "@tanstack/react-query";
import { HeadContent, Link, Outlet, Scripts, useLocation } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import AppHeader from "./AppHeader.tsx";
import Providers from "./Providers.tsx";

function ProtectedOutlet() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { data: session, isPending: isSessionPending } = authClient.useSession();
  const getAccountStatusFn = useServerFn(getAccountStatus);

  const user = session?.user ?? null;
  const isPublicLanding = pathname === "/";

  const accountStatusQuery = useQuery({
    queryKey: ["account-status", user?.id ?? null],
    queryFn: () => getAccountStatusFn(),
    enabled: !isSessionPending && user !== null,
    retry: 1,
  });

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
            <span>
              {isPendingApproval
                ? "PENDING ADMIN APPROVAL"
                : isCheckingInitial
                  ? "CHECKING ACCOUNT STATUS"
                  : "ACCOUNT STATUS UNAVAILABLE"}
            </span>
          </h1>
        </div>

        <Paper
          p="md"
          style={{
            backgroundColor: "var(--em-paper)",
            border: "2px solid var(--em-border-frame)",
            boxShadow: "inset 2px 2px 0 #ffffff, inset -2px -2px 0 var(--em-paper-lo)",
            color: "var(--em-ink)",
          }}
        >
          {isCheckingInitial ? (
            <Group gap="sm" role="status" aria-live="polite">
              <Loader size="xs" color="emerald" />
              <Text size="md" style={{ color: "var(--em-ink)" }}>
                Verifying your account approval status...
              </Text>
            </Group>
          ) : isPendingApproval ? (
            <Stack gap="md">
              <Text size="md" style={{ color: "var(--em-ink)", lineHeight: 1.4 }}>
                Your account is signed in, but an admin must approve it before you can access Teams
                or the AI Advisor.
              </Text>

              {discordUsername && (
                <Text size="sm" style={{ color: "var(--em-ink-muted)" }}>
                  Signed in as Discord user <strong>@{discordUsername}</strong>.
                </Text>
              )}

              <Group gap="sm">
                <Button
                  type="button"
                  loading={accountStatusQuery.isFetching}
                  disabled={accountStatusQuery.isFetching}
                  onClick={() => void accountStatusQuery.refetch()}
                >
                  {accountStatusQuery.isFetching ? "CHECKING STATUS..." : "REFRESH STATUS"}
                </Button>

                <Button component={Link} to="/" variant="default">
                  RETURN HOME
                </Button>
              </Group>
            </Stack>
          ) : (
            <Stack gap="md">
              <Alert role="alert" aria-live="assertive">
                {accountStatusQuery.isError
                  ? errorMessage
                  : "Your account status could not be confirmed. Please retry."}
              </Alert>

              <Group gap="sm">
                <Button
                  type="button"
                  loading={accountStatusQuery.isFetching}
                  disabled={accountStatusQuery.isFetching}
                  onClick={() => void accountStatusQuery.refetch()}
                >
                  {accountStatusQuery.isFetching ? "RETRYING..." : "RETRY"}
                </Button>

                <Button component={Link} to="/" variant="default">
                  RETURN HOME
                </Button>
              </Group>
            </Stack>
          )}
        </Paper>
      </div>
    </div>
  );
}

export default function RootComponent() {
  return (
    <html lang="en" {...mantineHtmlProps}>
      <head>
        <HeadContent />
        <ColorSchemeScript />
      </head>
      <body>
        <Providers>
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
