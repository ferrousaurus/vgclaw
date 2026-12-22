import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { Alert, Button, Group, Modal, Stack, Text, Textarea } from "@mantine/core";

export default function TeamEditorImportModal({
  opened,
  importText,
  importError,
  onTextChange,
  onClose,
  onSubmit,
}: Readonly<{
  opened: boolean;
  importText: string;
  importError: string | null;
  onTextChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}>) {
  return (
    <Modal opened={opened} onClose={onClose} title="IMPORT SHOWDOWN TEAM" size="lg" centered>
      <Stack gap="sm">
        <Alert role="note" className={classes.modalNote}>
          Importing replaces all 6 slots in your current team. Your battle format stays unchanged.
        </Alert>

        <Text className={classes.modalHint}>
          EVs are converted to editor stat points. Non-canonical values are rounded down to the
          nearest supported stat point (for example, 248 becomes 31). Level, IVs, Tera Type, and
          other unsupported details are not retained.
        </Text>

        <Textarea
          label="Pokémon Showdown team text"
          placeholder="Paste your Pokémon Showdown team export here..."
          value={importText}
          onChange={(event) => {
            onTextChange(event.currentTarget.value);
          }}
          rows={12}
          classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
        />

        {importError && (
          <Alert color="red" role="alert" aria-live="assertive">
            {importError}
          </Alert>
        )}

        <Group justify="flex-end" gap="sm">
          <Button type="button" variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={classes.dangerButton}
            disabled={importText.trim().length === 0}
            onClick={onSubmit}
          >
            Replace team
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
