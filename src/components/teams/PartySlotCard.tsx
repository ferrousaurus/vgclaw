import EmptyPartySlot from "#vgclaw/components/teams/EmptyPartySlot.tsx";
import SlotHeaderRow from "#vgclaw/components/teams/SlotHeaderRow.tsx";
import SlotMediaColumn from "#vgclaw/components/teams/SlotMediaColumn.tsx";
import SlotMovesGrid from "#vgclaw/components/teams/SlotMovesGrid.tsx";
import SlotNotesModal from "#vgclaw/components/teams/SlotNotesModal.tsx";
import SlotSkillsDrawer from "#vgclaw/components/teams/SlotSkillsDrawer.tsx";
import SlotStatsBar from "#vgclaw/components/teams/SlotStatsBar.tsx";
import {
  getPartySlotDisplay,
  getSlotStatTotal,
  getUnavailableReferences,
  type PartySlotClasses,
  type SlotUpdater,
} from "#vgclaw/components/teams/party-slot-helpers.ts";
import { maxStatPoints, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { Alert } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useId } from "react";

export {
  applySlotSpeciesChange,
  applySlotStatChange,
  canChooseGender,
  createRosterSlot,
  editorStats,
  formatSlotStatSegments,
  getAppearanceMenuOptions,
  getOtherMoveIds,
  getOtherSpecies,
  getPartySlotDisplay,
  getSlotStatTotal,
  getUnavailableReferences,
  natureOptions,
  type PartySlotClasses,
  type PopulatedRosterSlot,
  type SlotStatSegment,
  type SlotUpdater,
  type StatKey,
  type StatModifier,
} from "#vgclaw/components/teams/party-slot-helpers.ts";

export function PartySlotCard({
  slot,
  slotIndex,
  excludedSpecies,
  onChangeSpecies,
  onUpdateSlot,
  classes,
  saveStatus,
  saveError,
  onRetrySave,
  notesOpen: controlledNotesOpen,
  onNotesOpenChange,
}: Readonly<{
  slot: RosterSlot;
  slotIndex: number;
  excludedSpecies: readonly string[];
  onChangeSpecies: (id: string | null) => void;
  onUpdateSlot: SlotUpdater;
  classes: PartySlotClasses;
  saveStatus?: "idle" | "saving" | "saved" | "error";
  saveError?: string | null;
  onRetrySave?: () => void;
  notesOpen?: boolean;
  onNotesOpenChange?: (open: boolean) => void;
}>) {
  const [skillsExpanded, { toggle: toggleSkillsExpanded }] = useDisclosure();
  const [
    uncontrolledNotesOpen,
    { open: openUncontrolledNotesOpen, close: closeUncontrolledNotesOpen },
  ] = useDisclosure();

  const skillsPanelId = useId();
  const natureSelectId = useId();

  const notesOpen = controlledNotesOpen ?? uncontrolledNotesOpen;

  function setNotesModalOpen(open: boolean) {
    if (controlledNotesOpen === undefined) {
      if (open) {
        openUncontrolledNotesOpen();
      } else {
        closeUncontrolledNotesOpen();
      }
    }
    onNotesOpenChange?.(open);
  }

  if (slot === null) {
    return (
      <EmptyPartySlot
        slotIndex={slotIndex}
        excludedSpecies={excludedSpecies}
        onChangeSpecies={onChangeSpecies}
        classes={classes}
      />
    );
  }

  const display = getPartySlotDisplay(slot);
  const pointsUsed = getSlotStatTotal(slot);
  const pointsLeft = maxStatPoints - pointsUsed;
  const unavailableReferences = getUnavailableReferences(slot);
  const slotNotes = slot.notes ?? "";
  const hasNotes = slotNotes.trim().length > 0;

  return (
    <div className={`${classes.partySlot} ${classes.partySlotPopulated}`}>
      <SlotMediaColumn
        slot={slot}
        slotIndex={slotIndex}
        excludedSpecies={excludedSpecies}
        onChangeSpecies={onChangeSpecies}
        displayName={display.displayName}
        hasNotes={hasNotes}
        onOpenNotes={() => setNotesModalOpen(true)}
        classes={classes}
      />

      <div className={classes.slotBody}>
        {unavailableReferences.length > 0 && (
          <Alert color="yellow" role="status" className={classes.slotAlert}>
            Reference data unavailable for: {unavailableReferences.join(", ")}. Saved values
            retained.
          </Alert>
        )}

        <SlotHeaderRow
          slot={slot}
          slotIndex={slotIndex}
          display={display}
          onUpdateSlot={onUpdateSlot}
          classes={classes}
        />

        <SlotStatsBar
          display={display}
          pointsUsed={pointsUsed}
          skillsExpanded={skillsExpanded}
          skillsPanelId={skillsPanelId}
          onToggle={toggleSkillsExpanded}
          classes={classes}
        />

        {skillsExpanded && (
          <SlotSkillsDrawer
            slot={slot}
            displayName={display.displayName}
            pointsUsed={pointsUsed}
            pointsLeft={pointsLeft}
            skillsPanelId={skillsPanelId}
            natureSelectId={natureSelectId}
            onUpdateSlot={onUpdateSlot}
            classes={classes}
          />
        )}

        <SlotMovesGrid
          slot={slot}
          displayName={display.displayName}
          onUpdateSlot={onUpdateSlot}
          classes={classes}
        />
      </div>

      <SlotNotesModal
        opened={notesOpen}
        onClose={() => setNotesModalOpen(false)}
        displayName={display.displayName}
        slotNotes={slotNotes}
        saveStatus={saveStatus}
        saveError={saveError}
        onRetrySave={onRetrySave}
        onNotesChange={(notes) => {
          onUpdateSlot((current) => ({ ...current, notes }));
        }}
        classes={classes}
      />
    </div>
  );
}
