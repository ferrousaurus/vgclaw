import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { Alert, Button, Group, Modal, Stack, Text, Textarea } from "@mantine/core";
import type { RefObject } from "react";

export default function TeamEditorExportModal({
  opened,
  exportText,
  exportError,
  copyState,
  copyError,
  exportTextareaRef,
  onClose,
  onCopy,
}: Readonly<{
  opened: boolean;
  exportText: string;
  exportError: string | null;
  copyState: "idle" | "copied" | "error";
  copyError: string | null;
  exportTextareaRef: RefObject<HTMLTextAreaElement | null>;
  onClose: () => void;
  onCopy: () => void;
}>) {
  return (
    <Modal opened={opened} onClose={onClose} title="EXPORT SHOWDOWN TEAM" size="lg" centered>
      <Stack gap="sm">
        <Text className={classes.modalHint}>
          Stat points are exported as Level 50 EV equivalents (1 pt = 4 EVs, +8 EVs per additional
          point). Unsupported fields such as IVs or Tera Type are omitted.
        </Text>

        {exportError && (
          <Alert color="red" role="alert" aria-live="assertive">
            {exportError}
          </Alert>
        )}

        <Textarea
          ref={exportTextareaRef}
          label="Pokémon Showdown team text"
          value={exportText}
          readOnly
          rows={12}
          onFocus={(event) => event.currentTarget.select()}
          classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
        />

        {copyState === "error" && copyError && (
          <Alert color="red" role="alert" aria-live="assertive">
            {copyError}
          </Alert>
        )}

        {copyState === "copied" && (
          <Text role="status" aria-live="polite" className={classes.copySuccessText}>
            Copied to clipboard.
          </Text>
        )}

        <Group justify="flex-end" gap="sm">
          <Button type="button" variant="default" onClick={onClose}>
            Close
          </Button>
          <Button type="button" disabled={!exportText || exportError !== null} onClick={onCopy}>
            {copyState === "copied" ? "Copied" : "Copy"}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
