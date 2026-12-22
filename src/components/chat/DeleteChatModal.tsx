import classes from "#vgclaw/components/chat/TeamChats.module.css";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";

export type ChatDeleteTarget = {
  id: string;
  title: string;
};

export default function DeleteChatModal({
  opened,
  chatToDelete,
  isDeleting,
  deleteError,
  onClose,
  onConfirmDelete,
}: Readonly<{
  opened: boolean;
  chatToDelete: ChatDeleteTarget | null;
  isDeleting: boolean;
  deleteError: string | null;
  onClose: () => void;
  onConfirmDelete: () => void;
}>) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="DELETE CHAT"
      centered
      closeOnClickOutside={!isDeleting}
      closeOnEscape={!isDeleting}
      withCloseButton={!isDeleting}
    >
      {chatToDelete && (
        <Stack gap="sm" aria-busy={isDeleting}>
          <Text className={classes.deletePrompt}>
            Delete <strong>{chatToDelete.title}</strong> (
            <span className={classes.deleteChatId}>#{chatToDelete.id.slice(0, 8)}</span>)?
          </Text>

          <Alert role="note" className={classes.deleteWarning}>
            This permanently deletes the chat and its saved transcript. This action cannot be
            undone.
          </Alert>

          {deleteError && (
            <Alert color="red" role="alert" aria-live="assertive" title="Unable to delete chat">
              {deleteError}
            </Alert>
          )}

          <Group justify="flex-end" gap="sm">
            <Button
              type="button"
              variant="default"
              data-autofocus
              onClick={onClose}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className={classes.dangerButton}
              loading={isDeleting}
              disabled={isDeleting}
              onClick={onConfirmDelete}
            >
              {isDeleting ? "Deleting..." : "Delete chat"}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
