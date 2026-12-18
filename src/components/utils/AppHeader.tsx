import { getAccountStatus } from "#vgclaw/lib/admin/server.ts";
import { authClient } from "#vgclaw/lib/auth-client.ts";
import { Alert, Avatar, Button, Loader, Menu, Text, UnstyledButton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import AdminModal from "./AdminModal.tsx";
import classes from "./AppHeader.module.css";
import AuthModal from "./AuthModal.tsx";
import ThemeModal from "./ThemeModal.tsx";

type ModalId = "AUTH" | "ADMIN" | "THEME";

export default function AppHeader() {
  const { data: session, isPending: isSessionPending } = authClient.useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const getAccountStatusFn = useServerFn(getAccountStatus);

  const [modal, setModal] = useState<null | ModalId>(null);

  function handleCloseModal() {
    setModal(null);
  }

  function handleClickOpenAuthModal() {
    setModal("AUTH");
  }

  function handleClickOpenAdminModal() {
    setModal("ADMIN");
  }

  function handleClickOpenThemeModal() {
    setModal("AUTH");
  }

  const [menuOpened, { close: closeMenu, open: openMenu }] = useDisclosure();
  const [isSigningOut, { close: closeIsSigningOut, open: openIsSigningOut }] = useDisclosure();
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const user = session?.user ?? null;
  const displayName = user ? user.name?.trim() || user.email : "";

  const accountStatusQuery = useQuery({
    queryKey: ["account-status", user?.id ?? null],
    queryFn: () => getAccountStatusFn(),
    enabled: !isSessionPending && user !== null,
    retry: 1,
  });

  const accountStatus =
    user !== null && accountStatusQuery.isSuccess ? accountStatusQuery.data : null;
  const isPendingApproval = accountStatus?.status === "pending";
  const isAdmin = accountStatus?.status === "approved" && accountStatus.isAdmin === true;
  const discordUsername =
    accountStatus && accountStatus.status !== "unauthenticated"
      ? accountStatus.discordUsername
      : null;

  async function handleSignOut() {
    if (isSigningOut) return;

    setSignOutError(null);
    openIsSigningOut();

    try {
      const result = await authClient.signOut();
      if (result?.error) {
        setSignOutError(result.error.message || "Unable to sign out. Please try again.");
        return;
      }
      closeMenu();
      handleCloseModal();
      handleCloseModal();
      queryClient.removeQueries({ queryKey: ["account-status"] });
      queryClient.removeQueries({ queryKey: ["admin"] });
      queryClient.removeQueries({ queryKey: ["theme-preference"] });
      await router.invalidate();
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : "Unable to sign out. Please try again.",
      );
    } finally {
      closeIsSigningOut();
    }
  }

  return (
    <>
      <div className={classes.headerBar}>
        <div className={classes.leftGroup}>
          <Link to="/" className={classes.brandLink}>
            <span className={classes.brandEmblem} aria-hidden="true" />
            <span className={classes.brandText}>VGCLAW</span>
          </Link>

          <nav aria-label="Main navigation" className={classes.nav}>
            <Link
              to="/teams"
              className={classes.navLink}
              activeProps={{ className: `${classes.navLink} ${classes.navLinkActive}` }}
            >
              <span className={classes.navCursor} aria-hidden="true">
                ▶
              </span>
              <span>TEAMS</span>
            </Link>
          </nav>
        </div>

        {isSessionPending ? (
          <UnstyledButton
            type="button"
            disabled
            aria-label="Loading account status"
            aria-busy="true"
            className={`${classes.accountButton} ${classes.accountButtonLoading}`}
          >
            <span className={classes.avatarFrame} aria-hidden="true">
              <Loader size="xs" color="yellow" />
            </span>
          </UnstyledButton>
        ) : user ? (
          <Menu
            opened={menuOpened}
            onChange={(opened) => {
              if (!isSigningOut) {
                if (opened) {
                  openMenu();
                } else {
                  closeMenu();
                }
                if (!opened) {
                  setSignOutError(null);
                }
              }
            }}
            position="bottom-end"
            shadow="md"
            width={264}
          >
            <Menu.Target>
              <UnstyledButton
                type="button"
                aria-label={`Account menu for ${displayName}`}
                className={classes.accountButton}
              >
                <span className={classes.avatarFrame}>
                  <Avatar
                    src={user.image ?? undefined}
                    name={displayName}
                    alt={displayName}
                    color="initials"
                    radius={0}
                    size={26}
                  />
                </span>
                <span className={classes.trainerName}>{displayName}</span>
                {isPendingApproval && <span className={classes.pendingBadge}>PENDING</span>}
              </UnstyledButton>
            </Menu.Target>

            <Menu.Dropdown>
              <Menu.Label>
                <Text className={classes.menuName} truncate>
                  {user.name?.trim() || "Signed in"}
                </Text>
                <Text className={classes.menuEmail} truncate>
                  {discordUsername ? `@${discordUsername}` : user.email}
                </Text>
                {isAdmin && <span className={classes.adminBadge}>ADMIN</span>}
              </Menu.Label>

              {isPendingApproval && (
                <div className={classes.menuStatusBox} role="status" aria-live="polite">
                  <span>Your account is waiting for admin approval.</span>
                  <Button
                    type="button"
                    size="xs"
                    variant="default"
                    loading={accountStatusQuery.isFetching}
                    disabled={accountStatusQuery.isFetching}
                    onClick={() => void accountStatusQuery.refetch()}
                  >
                    {accountStatusQuery.isFetching ? "CHECKING..." : "REFRESH STATUS"}
                  </Button>
                </div>
              )}

              {accountStatusQuery.isError && (
                <Alert
                  color="red"
                  role="alert"
                  aria-live="assertive"
                  mx="xs"
                  my="xs"
                  p="xs"
                  fz="xs"
                >
                  <div>Unable to verify account status.</div>
                  <Button
                    type="button"
                    size="xs"
                    variant="default"
                    mt={6}
                    loading={accountStatusQuery.isFetching}
                    disabled={accountStatusQuery.isFetching}
                    onClick={() => void accountStatusQuery.refetch()}
                  >
                    RETRY
                  </Button>
                </Alert>
              )}

              {signOutError && (
                <Alert
                  color="red"
                  role="alert"
                  aria-live="assertive"
                  mx="xs"
                  my="xs"
                  p="xs"
                  fz="xs"
                >
                  {signOutError}
                </Alert>
              )}

              <Menu.Divider />

              <Menu.Item
                onClick={() => {
                  closeMenu();
                  handleClickOpenThemeModal();
                }}
              >
                THEME
              </Menu.Item>

              {isAdmin && (
                <>
                  <Menu.Divider />
                  <Menu.Item
                    onClick={() => {
                      closeMenu();
                      handleClickOpenAdminModal();
                    }}
                  >
                    ADMIN PANEL
                  </Menu.Item>
                </>
              )}

              <Menu.Divider />

              <Menu.Item
                color="red"
                closeMenuOnClick={false}
                disabled={isSigningOut}
                leftSection={isSigningOut ? <Loader size="xs" /> : undefined}
                onClick={handleSignOut}
              >
                {isSigningOut ? "Signing out..." : "SIGN OUT"}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        ) : (
          <UnstyledButton
            type="button"
            aria-label="Sign in with Discord"
            title="Sign in with Discord"
            onClick={() => handleClickOpenAuthModal()}
            className={classes.signInButton}
          >
            <span>SIGN IN</span>
          </UnstyledButton>
        )}
      </div>

      <AuthModal opened={modal === "AUTH"} onClose={() => handleCloseModal()} />
      <ThemeModal opened={user !== null && modal === "THEME"} onClose={() => handleCloseModal()} />
      <AdminModal opened={isAdmin && modal === "ADMIN"} onClose={() => handleCloseModal()} />
    </>
  );
}
