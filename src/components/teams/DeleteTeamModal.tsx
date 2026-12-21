import classes from "#vgclaw/components/teams/TeamsIndex.module.css";
import type { DeleteTarget } from "#vgclaw/components/teams/TeamCard.tsx";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";

export default function DeleteTeamModal({
  opened,
  teamToDelete,
  isDeleting,
  deleteError,
  onClose,
  onConfirmDelete,
}: Readonly<{
  opened: boolean;
  teamToDelete: DeleteTarget | null;
  isDeleting: boolean;
  deleteError: string | null;
  onClose: () => void;
  onConfirmDelete: () => void;
}>) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="DELETE TEAM"
      centered
      closeOnClickOutside={!isDeleting}
      closeOnEscape={!isDeleting}
      withCloseButton={!isDeleting}
    >
      {teamToDelete && (
        <Stack gap="sm" aria-busy={isDeleting}>
          <Text className={classes.deletePrompt}>
            Delete <strong>{teamToDelete.name}</strong> (
            <span className={classes.deleteTeamId}>#{teamToDelete.id.slice(0, 8)}</span>)?
          </Text>

          <Text className={classes.deleteRosterSummary}>{teamToDelete.speciesSummary}</Text>

          <Alert role="note" className={classes.deleteWarning}>
            This permanently deletes the team and its roster. This action cannot be undone.
          </Alert>

          {deleteError && (
            <Alert color="red" role="alert" aria-live="assertive" title="Unable to delete team">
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
              {isDeleting ? "Deleting..." : "Delete team"}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
