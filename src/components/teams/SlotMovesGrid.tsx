import PokemonMoveSelect from "#vgclaw/components/PokemonMoveSelect.tsx";
import {
  getOtherMoveIds,
  type PartySlotClasses,
  type PopulatedRosterSlot,
  type SlotUpdater,
} from "#vgclaw/components/teams/party-slot-helpers.ts";

export default function SlotMovesGrid({
  slot,
  displayName,
  onUpdateSlot,
  classes,
}: Readonly<{
  slot: PopulatedRosterSlot;
  displayName: string;
  onUpdateSlot: SlotUpdater;
  classes: PartySlotClasses;
}>) {
  const moveSelectClassNames = {
    input: classes.cardMoveInput,
    dropdown: classes.selectDropdown,
    option: classes.selectOption,
    section: classes.cardSelectSection,
  };

  return (
    <div className={classes.slotMovesGrid}>
      {slot.moves.map((move, moveIndex) => (
        <PokemonMoveSelect
          key={moveIndex}
          aria-label={`${displayName} move ${moveIndex + 1}`}
          placeholder="—"
          size="xs"
          classNames={moveSelectClassNames}
          pokemon={slot.id}
          value={move?.id ?? null}
          excludedMoveIds={getOtherMoveIds(slot.moves, moveIndex)}
          searchable
          onChange={(id) => {
            onUpdateSlot((current) => {
              if (id !== null) {
                const otherMoveIds = new Set(getOtherMoveIds(current.moves, moveIndex));
                if (otherMoveIds.has(id)) {
                  return current;
                }
              }
              const moves: typeof current.moves = [...current.moves];
              moves[moveIndex] = id === null ? null : { id };
              return { ...current, moves };
            });
          }}
        />
      ))}
    </div>
  );
}
