import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { useDebouncedDraft } from "#vgclaw/components/teams/use-debounced-draft.ts";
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
  const {
    draft: notesDraft,
    handleDraftChange,
    flushDraft,
  } = useDebouncedDraft(description, onDescriptionChange);

  // The modal unmounts its content on close, so close commits any keystrokes
  // still sitting in the draft before the autosave loses sight of them.
  function commitAndClose() {
    flushDraft();
    onClose();
  }

  return (
    <Modal opened={opened} onClose={commitAndClose} title="TEAM NOTES" size="lg" centered>
      <Stack gap="sm">
        <Textarea
          label="Team notes"
          placeholder="Add team strategy, lead plans, matchup notes, or speed tiers..."
          maxLength={maxNotesLength}
          value={notesDraft}
          autosize
          minRows={6}
          maxRows={14}
          classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
          onBlur={flushDraft}
          onChange={(event) => {
            handleDraftChange(event.currentTarget.value);
          }}
        />

        <div className={classes.modalNotesMeta}>
          <Text className={classes.modalHint}>Changes save automatically.</Text>
          <Text className={classes.modalHint}>
            {notesDraft.length}/{maxNotesLength}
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
          <Button type="button" variant="default" onClick={commitAndClose}>
            Close
          </Button>
        </div>
      </Stack>
    </Modal>
  );
}
