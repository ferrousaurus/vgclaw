import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { maxNotesLength } from "#vgclaw/lib/teams/notes.ts";
import { Button, Modal, Stack, Text, Textarea } from "@mantine/core";

export default function TeamEditorNotesModal({
  opened,
  description,
  onDescriptionChange,
  saveStatus,
  saveError,
  onRetrySave,
  onClose,
}: Readonly<{
  opened: boolean;
  description: string;
  onDescriptionChange: (description: string) => void;
  saveStatus: "idle" | "saving" | "saved" | "error";
  saveError: string | null;
  onRetrySave: () => void;
  onClose: () => void;
}>) {
  return (
    <Modal opened={opened} onClose={onClose} title="TEAM NOTES" size="lg" centered>
      <Stack gap="sm">
        <Textarea
          label="Team notes"
          placeholder="Add team strategy, lead plans, matchup notes, or speed tiers..."
          maxLength={maxNotesLength}
          value={description}
          autosize
          minRows={6}
          maxRows={14}
          classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
          onChange={(event) => {
            onDescriptionChange(event.currentTarget.value);
          }}
        />

        <div className={classes.modalNotesMeta}>
          <Text className={classes.modalHint}>Changes save automatically.</Text>
          <Text className={classes.modalHint}>
            {description.length}/{maxNotesLength}
          </Text>
        </div>

        <div className={classes.modalFooterRow}>
          <div className={classes.modalSaveStatus}>
            {saveStatus === "saving" && (
              <span role="status" aria-live="polite">
                Saving...
              </span>
            )}
            {saveStatus === "saved" && (
              <span role="status" aria-live="polite">
                Saved
              </span>
            )}
            {saveStatus === "error" && (
              <>
                <span role="alert" className={classes.modalSaveError}>
                  {saveError ? `Save failed: ${saveError}` : "Save failed"}
                </span>
                <Button type="button" size="compact-xs" color="red" onClick={onRetrySave}>
                  Retry
                </Button>
              </>
            )}
          </div>
          <Button type="button" variant="default" onClick={onClose}>
            Close
          </Button>
        </div>
      </Stack>
    </Modal>
  );
}
