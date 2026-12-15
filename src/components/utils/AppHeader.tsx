import { authClient } from "#vgclaw/lib/auth-client.ts";
import { Alert, Avatar, Loader, Menu, Text, UnstyledButton } from "@mantine/core";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import classes from "./AppHeader.module.css";
import AuthModal from "./AuthModal.tsx";

export default function AppHeader() {
  const { data: session, isPending } = authClient.useSession();
  const router = useRouter();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [menuOpened, setMenuOpened] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const user = session?.user ?? null;
  const displayName = user ? user.name?.trim() || user.email : "";

  async function handleSignOut() {
    if (isSigningOut) return;

    setSignOutError(null);
    setIsSigningOut(true);

    try {
      const result = await authClient.signOut();
      if (result?.error) {
        setSignOutError(result.error.message || "Unable to sign out. Please try again.");
        return;
      }
      setMenuOpened(false);
      await router.invalidate();
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : "Unable to sign out. Please try again.",
      );
    } finally {
      setIsSigningOut(false);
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

            <Link
              to="/chat"
              className={classes.navLink}
              activeProps={{ className: `${classes.navLink} ${classes.navLinkActive}` }}
            >
              <span className={classes.navCursor} aria-hidden="true">
                ▶
              </span>
              <span>ADVISOR</span>
            </Link>
          </nav>
        </div>

        {isPending ? (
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
                setMenuOpened(opened);
                if (!opened) setSignOutError(null);
              }
            }}
            position="bottom-end"
            shadow="md"
            width={248}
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
              </UnstyledButton>
            </Menu.Target>

            <Menu.Dropdown>
              <Menu.Label>
                <Text className={classes.menuName} truncate>
                  {user.name?.trim() || "Signed in"}
                </Text>
                <Text className={classes.menuEmail} truncate>
                  {user.email}
                </Text>
              </Menu.Label>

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
            onClick={() => setAuthModalOpen(true)}
            className={classes.signInButton}
          >
            <span>SIGN IN</span>
          </UnstyledButton>
        )}
      </div>

      <AuthModal opened={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </>
  );
}
