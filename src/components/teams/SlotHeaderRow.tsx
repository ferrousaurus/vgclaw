import HeldItemSelect from "#vgclaw/components/HeldItemSelect.tsx";
import PokemonAbilitySelect from "#vgclaw/components/PokemonAbilitySelect.tsx";
import {
  canChooseGender,
  type PartySlotClasses,
  type PartySlotDisplay,
  type PopulatedRosterSlot,
  type SlotUpdater,
} from "#vgclaw/components/teams/party-slot-helpers.ts";
import { SlotAppearanceMenu, SlotGenderMenu } from "#vgclaw/components/teams/SlotTraitsMenus.tsx";
import { TextInput } from "@mantine/core";

export default function SlotHeaderRow({
  slot,
  slotIndex,
  display,
  onUpdateSlot,
  classes,
}: Readonly<{
  slot: PopulatedRosterSlot;
  slotIndex: number;
  display: PartySlotDisplay;
  onUpdateSlot: SlotUpdater;
  classes: PartySlotClasses;
}>) {
  const showGenderMenu = canChooseGender(display.species);
  const selectClassNames = {
    input: classes.cardSelectInput,
    dropdown: classes.selectDropdown,
    option: classes.selectOption,
    section: classes.cardSelectSection,
  };

  return (
    <div className={classes.slotHeaderRow}>
      <div className={classes.slotTraitsGroup}>
        {showGenderMenu && (
          <SlotGenderMenu
            slot={slot}
            displayName={display.displayName}
            onUpdateSlot={onUpdateSlot}
            classes={classes}
          />
        )}

        <SlotAppearanceMenu
          slot={slot}
          displayName={display.displayName}
          onUpdateSlot={onUpdateSlot}
          classes={classes}
        />
      </div>

      <TextInput
        aria-label={`Slot ${slotIndex + 1} nickname`}
        placeholder={display.speciesName}
        maxLength={12}
        size="xs"
        value={slot.nickname}
        classNames={{ input: classes.slotNicknameInput }}
        onChange={(event) => {
          const nickname = event.currentTarget.value;
          onUpdateSlot((current) => ({ ...current, nickname }));
        }}
      />

      <div className={classes.slotGearStack}>
        <PokemonAbilitySelect
          aria-label={`${display.displayName} ability`}
          placeholder="No Ability"
          size="xs"
          classNames={selectClassNames}
          pokemon={slot.id}
          value={slot.ability?.id ?? null}
          onChange={(id) => {
            onUpdateSlot((current) => ({
              ...current,
              ability: id === null ? null : { id },
            }));
          }}
        />
        <HeldItemSelect
          aria-label={`${display.displayName} held item`}
          placeholder="No Item"
          size="xs"
          classNames={selectClassNames}
          value={slot.item?.id ?? null}
          searchable
          onChange={(id) => {
            onUpdateSlot((current) => ({
              ...current,
              item: id === null ? null : { id },
            }));
          }}
        />
      </div>
    </div>
  );
}
