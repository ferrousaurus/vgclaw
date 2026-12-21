import {
  getAppearanceMenuOptions,
  getGenderBadge,
  getGenderLabel,
  type PartySlotClasses,
  type PopulatedRosterSlot,
  type SlotUpdater,
} from "#vgclaw/components/teams/party-slot-helpers.ts";
import { ActionIcon, Menu } from "@mantine/core";

export function SlotGenderMenu({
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
  const genderBadge = getGenderBadge(slot.gender);
  const genderLabel = getGenderLabel(slot.gender);

  return (
    <Menu position="bottom-start" withinPortal>
      <Menu.Target>
        <ActionIcon
          type="button"
          variant="default"
          size="sm"
          className={classes.slotTraitsButton}
          aria-label={`Edit ${displayName} gender (${genderLabel})`}
          title={`Gender: ${genderLabel}`}
        >
          <span aria-hidden="true">{genderBadge}</span>
        </ActionIcon>
      </Menu.Target>

      <Menu.Dropdown className={classes.selectDropdown}>
        <Menu.Item
          className={classes.selectOption}
          data-checked={slot.gender === "M" || undefined}
          onClick={() => onUpdateSlot((current) => ({ ...current, gender: "M" }))}
        >
          Male
        </Menu.Item>
        <Menu.Item
          className={classes.selectOption}
          data-checked={slot.gender === "F" || undefined}
          onClick={() => onUpdateSlot((current) => ({ ...current, gender: "F" }))}
        >
          Female
        </Menu.Item>
        <Menu.Item
          className={classes.selectOption}
          data-checked={slot.gender === null || undefined}
          onClick={() => onUpdateSlot((current) => ({ ...current, gender: null }))}
        >
          Unspecified
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

export function SlotAppearanceMenu({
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
  const appearanceLabel = slot.shiny ? "Shiny" : "Standard";
  const appearanceOptions = getAppearanceMenuOptions(slot);

  return (
    <Menu position="bottom-start" withinPortal>
      <Menu.Target>
        <ActionIcon
          type="button"
          variant="default"
          size="sm"
          className={`${classes.slotTraitsButton} ${slot.shiny ? classes.slotShinyActive : ""}`}
          aria-label={`Edit ${displayName} appearance (${appearanceLabel})`}
          title={`Appearance: ${appearanceLabel}`}
        >
          <span aria-hidden="true">{slot.shiny ? "★" : "☆"}</span>
        </ActionIcon>
      </Menu.Target>

      <Menu.Dropdown className={classes.selectDropdown}>
        {appearanceOptions.map((option) => (
          <Menu.Item
            key={option.value}
            className={classes.selectOption}
            data-checked={slot.shiny === option.shiny || undefined}
            leftSection={
              option.sprite ? (
                <img
                  src={option.sprite.url}
                  width={option.sprite.w}
                  height={option.sprite.h}
                  alt=""
                  className={classes.appearanceMenuSprite}
                />
              ) : undefined
            }
            onClick={() => onUpdateSlot((current) => ({ ...current, shiny: option.shiny }))}
          >
            {option.label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
