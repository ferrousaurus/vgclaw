import SpeciesSpriteSelect from "#vgclaw/components/teams/SpeciesSpriteSelect.tsx";
import type { PartySlotClasses } from "#vgclaw/components/teams/party-slot-helpers.ts";
import { maxStatPoints } from "#vgclaw/lib/teams/roster.ts";

export default function EmptyPartySlot({
  slotIndex,
  excludedSpecies,
  onChangeSpecies,
  classes,
}: Readonly<{
  slotIndex: number;
  excludedSpecies: readonly string[];
  onChangeSpecies: (id: string | null) => void;
  classes: PartySlotClasses;
}>) {
  return (
    <div className={`${classes.partySlot} ${classes.partySlotEmpty}`}>
      <SpeciesSpriteSelect
        slot={null}
        slotIndex={slotIndex}
        excludedSpecies={excludedSpecies}
        onChangeSpecies={onChangeSpecies}
        classes={classes}
      />

      <div className={classes.slotEmptyBody}>
        <span className={classes.slotName}>EMPTY SLOT</span>
        <span className={classes.slotEmptyHint}>
          Select sprite to add Pokémon (0/{maxStatPoints} PTS)
        </span>
      </div>
    </div>
  );
}
