import { authClient } from "#vgclaw/lib/auth-client.ts";
import { queryKeyRoots } from "#vgclaw/lib/query-keys.ts";
import { Alert, Button, Modal, Stack, Text } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export type AuthModalProps = {
  opened: boolean;
  onClose: () => void;
};

const DISCORD_SIGN_IN_ERROR = "Unable to sign in with Discord. Please try again.";
// Pinned same-origin callback path. better-auth validates it server-side
// against its baseURL (hardening that baseURL is VG-008's scope).
export const DISCORD_SIGN_IN_CALLBACK_URL = "/";

export default function AuthModal({ opened, onClose }: Readonly<AuthModalProps>) {
  const queryClient = useQueryClient();
  const discordSignIn = useMutation({
    mutationFn: async () => {
      const result = await authClient.signIn.social({
        provider: "discord",
        callbackURL: DISCORD_SIGN_IN_CALLBACK_URL,
      });

      const hasRedirect = Boolean(result?.data?.redirect && result.data.url);
      if (result?.error || !hasRedirect) {
        throw new Error(DISCORD_SIGN_IN_ERROR);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
    },
    retry: false,
  });
  const isSubmitting = discordSignIn.isPending || discordSignIn.isSuccess;

  function handleClose() {
    if (isSubmitting) {
      return;
    }
    discordSignIn.reset();
    onClose();
  }

  function handleDiscordSignIn() {
    if (isSubmitting) {
      return;
    }
    discordSignIn.mutate();
  }

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title="TRAINER SIGN IN"
      centered
      closeOnClickOutside={!isSubmitting}
      closeOnEscape={!isSubmitting}
      withCloseButton={!isSubmitting}
    >
      <Stack gap="md" aria-busy={isSubmitting}>
        <Text size="md" style={{ color: "var(--ui-ink)", lineHeight: 1.35 }}>
          Sign in with your Discord account to save teams and use the AI advisor.
        </Text>

        <Alert
          role="note"
          style={{
            borderColor: "var(--ui-info-border)",
            backgroundColor: "var(--ui-info-bg)",
            color: "var(--ui-info-ink)",
            boxShadow: "var(--ui-bevel-paper)",
          }}
        >
          New accounts require admin approval before you can access teams or chat. After signing in,
          you can check your approval status from the header menu.
        </Alert>

        {discordSignIn.isError && (
          <Alert color="red" role="alert" aria-live="assertive">
            {DISCORD_SIGN_IN_ERROR}
          </Alert>
        )}

        <Button
          type="button"
          onClick={handleDiscordSignIn}
          loading={isSubmitting}
          leftSection={<DiscordIcon />}
          fullWidth
          size="md"
        >
          {isSubmitting ? "CONNECTING TO DISCORD..." : "CONTINUE WITH DISCORD"}
        </Button>
      </Stack>
    </Modal>
  );
}

function DiscordIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}
