import type { PartySlotClasses } from "#vgclaw/components/teams/party-slot-helpers.ts";
import { useDebouncedDraft } from "#vgclaw/components/teams/use-debounced-draft.ts";
import { maxNotesLength } from "#vgclaw/lib/teams/notes.ts";
import { Button, Modal, Stack, Text, Textarea } from "@mantine/core";

export default function SlotNotesModal({
  opened,
  onClose,
  displayName,
  slotNotes,
  saveStatus,
  saveError,
  onRetrySave,
  onNotesChange,
  classes,
}: Readonly<{
  opened: boolean;
  onClose: () => void;
  displayName: string;
  slotNotes: string;
  saveStatus?: "idle" | "saving" | "saved" | "error";
  saveError?: string | null;
  onRetrySave?: () => void;
  onNotesChange: (notes: string) => void;
  classes: PartySlotClasses;
}>) {
  const {
    draft: notesDraft,
    handleDraftChange,
    flushDraft,
  } = useDebouncedDraft(slotNotes, onNotesChange);

  // The modal unmounts its content on close, so close commits any keystrokes
  // still sitting in the draft before the autosave loses sight of them.
  function commitAndClose() {
    flushDraft();
    onClose();
  }

  return (
    <Modal
      opened={opened}
      onClose={commitAndClose}
      title={`${displayName.toUpperCase()} NOTES`}
      size="md"
      centered
    >
      <Stack gap="sm">
        <Textarea
          label="Pokémon notes"
          placeholder={`Add matchup notes, stat reasoning, or move choices for ${displayName}...`}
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
                {onRetrySave && (
                  <Button type="button" size="compact-xs" color="red" onClick={onRetrySave}>
                    Retry
                  </Button>
                )}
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
