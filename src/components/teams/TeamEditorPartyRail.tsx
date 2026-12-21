import {
  getOtherSpecies,
  PartySlotCard,
  type PopulatedRosterSlot,
} from "#vgclaw/components/teams/PartySlotCard.tsx";
import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { Button } from "@mantine/core";

function PartyRailActions({
  populatedCount,
  onImport,
  onExport,
}: Readonly<{
  populatedCount: number;
  onImport: () => void;
  onExport: () => void;
}>) {
  return (
    <span>
      <div className={classes.headerActions}>
        <Button.Group>
          <Button
            type="button"
            size="compact-xs"
            variant="default"
            className={classes.headerActionButton}
            onClick={onImport}
          >
            Import
          </Button>
          <Button
            type="button"
            size="compact-xs"
            variant="default"
            className={classes.headerActionButton}
            disabled={populatedCount === 0}
            onClick={onExport}
          >
            Export
          </Button>
        </Button.Group>
        <span>{populatedCount}/6</span>
      </div>
    </span>
  );
}

export default function TeamEditorPartyRail({
  roster,
  populatedCount,
  effectiveActiveNotesSlotIndex,
  onImport,
  onExport,
  onChangeSpecies,
  onUpdateSlot,
  onSlotNotesOpenChange,
  saveStatus,
  saveError,
  onRetrySave,
}: Readonly<{
  roster: Roster;
  populatedCount: number;
  effectiveActiveNotesSlotIndex: number | null;
  onImport: () => void;
  onExport: () => void;
  onChangeSpecies: (index: number, id: string | null) => void;
  onUpdateSlot: (index: number, update: (slot: PopulatedRosterSlot) => PopulatedRosterSlot) => void;
  onSlotNotesOpenChange: (index: number, open: boolean) => void;
  saveStatus?: "idle" | "saving" | "saved" | "error";
  saveError?: string | null;
  onRetrySave: () => void;
}>) {
  return (
    <section className={classes.partyRail} aria-label="Party slots">
      <div className={classes.partyRailHeader}>
        <h2 className={classes.partyRailHeading}>PARTY POKéMON</h2>
        <PartyRailActions populatedCount={populatedCount} onImport={onImport} onExport={onExport} />
      </div>

      <div className={classes.partyList}>
        {roster.map((slot, index) => (
          <PartySlotCard
            // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- the roster is a fixed six-slot tuple whose position is the slot identity; slots never reorder
            key={index}
            slot={slot}
            slotIndex={index}
            excludedSpecies={getOtherSpecies(roster, index)}
            onChangeSpecies={(id) => onChangeSpecies(index, id)}
            onUpdateSlot={(update) => onUpdateSlot(index, update)}
            classes={classes}
            saveStatus={saveStatus}
            saveError={saveError}
            onRetrySave={onRetrySave}
            notesOpen={effectiveActiveNotesSlotIndex === index}
            onNotesOpenChange={(open) => onSlotNotesOpenChange(index, open)}
          />
        ))}
      </div>
    </section>
  );
}
