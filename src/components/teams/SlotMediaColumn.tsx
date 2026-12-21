import SpeciesSpriteSelect from "#vgclaw/components/teams/SpeciesSpriteSelect.tsx";
import type { PartySlotClasses } from "#vgclaw/components/teams/party-slot-helpers.ts";
import type { RosterSlot } from "#vgclaw/lib/teams/roster.ts";

export default function SlotMediaColumn({
  slot,
  slotIndex,
  excludedSpecies,
  onChangeSpecies,
  displayName,
  hasNotes,
  onOpenNotes,
  classes,
}: Readonly<{
  slot: RosterSlot;
  slotIndex: number;
  excludedSpecies: readonly string[];
  onChangeSpecies: (id: string | null) => void;
  displayName: string;
  hasNotes: boolean;
  onOpenNotes: () => void;
  classes: PartySlotClasses;
}>) {
  return (
    <div className={classes.slotMediaColumn}>
      <SpeciesSpriteSelect
        slot={slot}
        slotIndex={slotIndex}
        excludedSpecies={excludedSpecies}
        onChangeSpecies={onChangeSpecies}
        classes={classes}
      />
      <button
        type="button"
        className={classes.slotNotesButton}
        data-has-notes={hasNotes || undefined}
        aria-label={`Edit ${displayName} notes`}
        title={hasNotes ? `Edit ${displayName} notes (has notes)` : `Edit ${displayName} notes`}
        onClick={onOpenNotes}
      >
        Notes
      </button>
    </div>
  );
}
