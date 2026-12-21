import type { PartySlotClasses } from "#vgclaw/components/teams/party-slot-helpers.ts";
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
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`${displayName.toUpperCase()} NOTES`}
      size="md"
      centered
    >
      <Stack gap="sm">
        <Textarea
          label="Pokémon notes"
          placeholder={`Add matchup notes, stat reasoning, or move choices for ${displayName}...`}
          maxLength={maxNotesLength}
          value={slotNotes}
          autosize
          minRows={6}
          maxRows={14}
          classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
          onChange={(event) => {
            onNotesChange(event.currentTarget.value);
          }}
        />

        <div className={classes.modalNotesMeta}>
          <Text className={classes.modalHint}>Changes save automatically.</Text>
          <Text className={classes.modalHint}>
            {slotNotes.length}/{maxNotesLength}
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
          <Button type="button" variant="default" onClick={onClose}>
            Close
          </Button>
        </div>
      </Stack>
    </Modal>
  );
}
