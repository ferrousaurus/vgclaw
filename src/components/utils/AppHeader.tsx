import { authClient } from "#vgclaw/lib/auth-client.ts";
import { accountStatusOptions } from "#vgclaw/lib/queries.ts";
import { queryKeyRoots } from "#vgclaw/lib/query-keys.ts";
import { Alert, Avatar, Button, Loader, Menu, Text, UnstyledButton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import AdminModal from "./AdminModal.tsx";
import classes from "./AppHeader.module.css";
import AuthModal from "./AuthModal.tsx";
import ModelModal from "./ModelModal.tsx";
import ThemeModal from "./ThemeModal.tsx";

type ModalId = "AUTH" | "ADMIN" | "MODEL" | "THEME";

function getSignOutError(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Unable to sign out. Please try again.";
}

type HeaderUser = {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

type AccountStatusData =
  | { status: "unauthenticated" }
  | { status: "pending"; isAdmin: boolean; discordUsername: string | null }
  | { status: "approved"; isAdmin: boolean; discordUsername: string | null };

type AccountStatusDetails = {
  isPendingApproval: boolean;
  isApproved: boolean;
  isAdmin: boolean;
  discordUsername: string | null;
};

function getDisplayName(user: HeaderUser | null): string {
  if (user === null) {
    return "";
  }
  return user.name?.trim() || (user.email ?? "");
}

function getAccountMenuName(user: HeaderUser | null): string {
  return user?.name?.trim() || "Signed in";
}

function getAccountMenuEmail(user: HeaderUser | null): string {
  return user?.email ?? "";
}

function getAccountMenuImage(user: HeaderUser | null): string | undefined {
  return user?.image ?? undefined;
}

function getAccountStatusDetails(
  hasUser: boolean,
  isSuccess: boolean,
  data: AccountStatusData | null | undefined,
): AccountStatusDetails {
  if (
    !hasUser ||
    !isSuccess ||
    data === null ||
    data === undefined ||
    data.status === "unauthenticated"
  ) {
    return { isPendingApproval: false, isApproved: false, isAdmin: false, discordUsername: null };
  }
  return {
    isPendingApproval: data.status === "pending",
    isApproved: data.status === "approved",
    isAdmin: data.status === "approved" && data.isAdmin === true,
    discordUsername: data.discordUsername,
  };
}

async function signOutAccount(): Promise<void> {
  const result = await authClient.signOut();
  if (result?.error) {
    throw new Error(result.error.message || "Unable to sign out. Please try again.");
  }
}

function getSignOutErrorText(isError: boolean, error: unknown): string | null {
  if (!isError) {
    return null;
  }
  return getSignOutError(error);
}

function AccountLoadingButton() {
  return (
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
  );
}

function SignInButton({ onOpenAuthModal }: Readonly<{ onOpenAuthModal: () => void }>) {
  return (
    <UnstyledButton
      type="button"
      aria-label="Sign in with Discord"
      title="Sign in with Discord"
      onClick={onOpenAuthModal}
      className={classes.signInButton}
    >
      <span>SIGN IN</span>
    </UnstyledButton>
  );
}

type AccountMenuDropdownProps = {
  userName: string;
  userEmail: string;
  discordUsername: string | null;
  isPendingApproval: boolean;
  isApproved: boolean;
  isAdmin: boolean;
  isSigningOut: boolean;
  signOutError: string | null;
  isStatusFetching: boolean;
  isStatusError: boolean;
  onRefetchStatus: () => void;
  onOpenThemeModal: () => void;
  onOpenModelModal: () => void;
  onOpenAdminModal: () => void;
  onCloseMenu: () => void;
  onSignOut: () => void;
};

function AccountMenuDropdown({
  userName,
  userEmail,
  discordUsername,
  isPendingApproval,
  isApproved,
  isAdmin,
  isSigningOut,
  signOutError,
  isStatusFetching,
  isStatusError,
  onRefetchStatus,
  onOpenThemeModal,
  onOpenModelModal,
  onOpenAdminModal,
  onCloseMenu,
  onSignOut,
}: Readonly<AccountMenuDropdownProps>) {
  return (
    <Menu.Dropdown>
      <Menu.Label>
        <Text className={classes.menuName} truncate>
          {userName}
        </Text>
        <Text className={classes.menuEmail} truncate>
          {discordUsername ? `@${discordUsername}` : userEmail}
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
            loading={isStatusFetching}
            disabled={isStatusFetching}
            onClick={onRefetchStatus}
          >
            {isStatusFetching ? "CHECKING..." : "REFRESH STATUS"}
          </Button>
        </div>
      )}

      {isStatusError && (
        <Alert color="red" role="alert" aria-live="assertive" mx="xs" my="xs" p="xs" fz="xs">
          <div>Unable to verify account status.</div>
          <Button
            type="button"
            size="xs"
            variant="default"
            mt={6}
            loading={isStatusFetching}
            disabled={isStatusFetching}
            onClick={onRefetchStatus}
          >
            RETRY
          </Button>
        </Alert>
      )}

      {signOutError && (
        <Alert color="red" role="alert" aria-live="assertive" mx="xs" my="xs" p="xs" fz="xs">
          {signOutError}
        </Alert>
      )}

      <Menu.Divider />

      <Menu.Item
        onClick={() => {
          onCloseMenu();
          onOpenThemeModal();
        }}
      >
        THEME
      </Menu.Item>

      {isApproved && (
        <Menu.Item
          onClick={() => {
            onCloseMenu();
            onOpenModelModal();
          }}
        >
          CHAT MODEL
        </Menu.Item>
      )}

      {isAdmin && (
        <>
          <Menu.Divider />
          <Menu.Item
            onClick={() => {
              onCloseMenu();
              onOpenAdminModal();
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
        onClick={onSignOut}
      >
        {isSigningOut ? "Signing out..." : "SIGN OUT"}
      </Menu.Item>
    </Menu.Dropdown>
  );
}

type AccountMenuProps = {
  menuOpened: boolean;
  displayName: string;
  userImage: string | undefined;
  isPendingApproval: boolean;
  onMenuChange: (opened: boolean) => void;
} & Pick<
  AccountMenuDropdownProps,
  | "userName"
  | "userEmail"
  | "discordUsername"
  | "isApproved"
  | "isAdmin"
  | "isSigningOut"
  | "signOutError"
  | "isStatusFetching"
  | "isStatusError"
  | "onRefetchStatus"
  | "onOpenThemeModal"
  | "onOpenModelModal"
  | "onOpenAdminModal"
  | "onCloseMenu"
  | "onSignOut"
>;

function AccountMenu({
  menuOpened,
  displayName,
  userImage,
  isPendingApproval,
  onMenuChange,
  ...dropdownProps
}: Readonly<AccountMenuProps>) {
  return (
    <Menu opened={menuOpened} onChange={onMenuChange} position="bottom-end" shadow="md" width={264}>
      <Menu.Target>
        <UnstyledButton
          type="button"
          aria-label={`Account menu for ${displayName}`}
          className={classes.accountButton}
        >
          <span className={classes.avatarFrame}>
            <Avatar
              src={userImage}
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

      <AccountMenuDropdown isPendingApproval={isPendingApproval} {...dropdownProps} />
    </Menu>
  );
}

type AppHeaderAccountControlProps = AccountMenuProps & {
  isSessionPending: boolean;
  hasUser: boolean;
  onOpenAuthModal: () => void;
};

function AppHeaderAccountControl({
  isSessionPending,
  hasUser,
  onOpenAuthModal,
  ...menuProps
}: Readonly<AppHeaderAccountControlProps>) {
  if (isSessionPending) {
    return <AccountLoadingButton />;
  }
  if (hasUser) {
    return <AccountMenu {...menuProps} />;
  }
  return <SignInButton onOpenAuthModal={onOpenAuthModal} />;
}

export default function AppHeader() {
  const { data: session, isPending: isSessionPending } = authClient.useSession();
  const router = useRouter();
  const queryClient = useQueryClient();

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

  function handleClickOpenModelModal() {
    setModal("MODEL");
  }

  function handleClickOpenThemeModal() {
    setModal("THEME");
  }

  const [menuOpened, { close: closeMenu, open: openMenu }] = useDisclosure();

  const user = session?.user ?? null;
  const displayName = getDisplayName(user);

  const accountStatusQuery = useQuery({
    ...accountStatusOptions(user?.id ?? null),
    enabled: !isSessionPending && user !== null,
  });

  const signOutMutation = useMutation({
    mutationFn: signOutAccount,
    onSuccess: () => {
      closeMenu();
      handleCloseModal();
      queryClient.removeQueries({ queryKey: queryKeyRoots.accountStatus });
      queryClient.removeQueries({ queryKey: queryKeyRoots.admin });
      queryClient.removeQueries({ queryKey: queryKeyRoots.chatModels });
      queryClient.removeQueries({ queryKey: queryKeyRoots.themePreference });
      queryClient.removeQueries({ queryKey: queryKeyRoots.teams });
      void router.invalidate();
    },
  });

  const isSigningOut = signOutMutation.isPending;
  const signOutError = getSignOutErrorText(signOutMutation.isError, signOutMutation.error);

  const { isPendingApproval, isApproved, isAdmin, discordUsername } = getAccountStatusDetails(
    user !== null,
    accountStatusQuery.isSuccess,
    accountStatusQuery.data,
  );

  function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    signOutMutation.reset();
    signOutMutation.mutate();
  }

  function handleMenuChange(opened: boolean) {
    if (isSigningOut) {
      return;
    }
    if (opened) {
      openMenu();
    } else {
      closeMenu();
    }
    if (!opened) {
      signOutMutation.reset();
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

        <AppHeaderAccountControl
          isSessionPending={isSessionPending}
          hasUser={user !== null}
          onOpenAuthModal={handleClickOpenAuthModal}
          menuOpened={menuOpened}
          displayName={displayName}
          userImage={getAccountMenuImage(user)}
          isPendingApproval={isPendingApproval}
          onMenuChange={handleMenuChange}
          userName={getAccountMenuName(user)}
          userEmail={getAccountMenuEmail(user)}
          discordUsername={discordUsername}
          isApproved={isApproved}
          isAdmin={isAdmin}
          isSigningOut={isSigningOut}
          signOutError={signOutError}
          isStatusFetching={accountStatusQuery.isFetching}
          isStatusError={accountStatusQuery.isError}
          onRefetchStatus={() => void accountStatusQuery.refetch()}
          onOpenThemeModal={handleClickOpenThemeModal}
          onOpenModelModal={handleClickOpenModelModal}
          onOpenAdminModal={handleClickOpenAdminModal}
          onCloseMenu={closeMenu}
          onSignOut={handleSignOut}
        />
      </div>

      <AuthModal opened={modal === "AUTH"} onClose={() => handleCloseModal()} />
      <ThemeModal opened={user !== null && modal === "THEME"} onClose={() => handleCloseModal()} />
      <ModelModal opened={isApproved && modal === "MODEL"} onClose={() => handleCloseModal()} />
      <AdminModal opened={isAdmin && modal === "ADMIN"} onClose={() => handleCloseModal()} />
    </>
  );
}
