import { pokedexRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import HeldItemSelect from "#vgclaw/components/HeldItemSelect.tsx";
import PokemonAbilitySelect from "#vgclaw/components/PokemonAbilitySelect.tsx";
import PokemonMoveSelect from "#vgclaw/components/PokemonMoveSelect.tsx";
import { getChampionsSpeciesOptions } from "#vgclaw/lib/teams/champions-species.ts";
import { getRosterReference, type RosterReferenceKind } from "#vgclaw/lib/teams/identifiers.ts";
import { maxNotesLength } from "#vgclaw/lib/teams/notes.ts";
import { maxStatPoints, type Roster, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import {
  ActionIcon,
  Alert,
  Button,
  Combobox,
  Menu,
  Modal,
  Select,
  Slider,
  Stack,
  Text,
  Textarea,
  TextInput,
  useCombobox,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { Dex } from "@pkmn/dex";
import { Sprites } from "@pkmn/img";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

const slotStatOrder = [
  ["hp", "HP"],
  ["atk", "ATK"],
  ["def", "DEF"],
  ["spa", "SPA"],
  ["spd", "SPD"],
  ["spe", "SPE"],
] as const;

export const editorStats = [
  ["hp", "HP"],
  ["atk", "Atk"],
  ["def", "Def"],
  ["spa", "SpA"],
  ["spd", "SpD"],
  ["spe", "Spe"],
] as const;

export type StatKey = (typeof editorStats)[number][0];

const statLabels: Record<string, string> = Object.fromEntries(editorStats);

export const natureOptions = Dex.natures.all().map(({ id, name, plus, minus }) => ({
  value: id,
  label:
    plus && minus ? `${name} (+${statLabels[plus]}, −${statLabels[minus]})` : `${name} (neutral)`,
}));

export type StatModifier = "+" | "−" | "";

export type SlotStatSegment = {
  key: StatKey;
  text: string;
  modifier: StatModifier;
};

export type PopulatedRosterSlot = NonNullable<RosterSlot>;
export type SlotUpdater = (update: (slot: PopulatedRosterSlot) => PopulatedRosterSlot) => void;
export type PartySlotClasses = Readonly<Record<string, string>>;

export function getOtherMoveIds(moves: PopulatedRosterSlot["moves"], moveIndex: number) {
  return moves.flatMap((move, index) => (move && index !== moveIndex ? [move.id] : []));
}

export function getOtherSpecies(roster: Roster, slotIndex: number) {
  return roster.flatMap((slot, index) =>
    slot && index !== slotIndex ? [Dex.species.get(slot.id).baseSpecies] : [],
  );
}

export function getSlotStatTotal(slot: PopulatedRosterSlot): number {
  return editorStats.reduce((sum, [key]) => sum + slot[key], 0);
}

export function applySlotStatChange(
  slot: PopulatedRosterSlot,
  stat: StatKey,
  value: number,
): PopulatedRosterSlot {
  const remaining = maxStatPoints - getSlotStatTotal(slot);
  const nextValue = Math.max(0, Math.min(32, value, slot[stat] + remaining));
  return { ...slot, [stat]: nextValue };
}

export function getUnavailableReferences(slot: PopulatedRosterSlot): string[] {
  const references: [RosterReferenceKind, string][] = [
    ["species", slot.id],
    ["nature", slot.nature],
  ];
  if (slot.ability) {
    references.push(["ability", slot.ability.id]);
  }
  if (slot.item) {
    references.push(["item", slot.item.id]);
  }
  for (const move of slot.moves) {
    if (move) {
      references.push(["move", move.id]);
    }
  }
  return references.flatMap(([kind, id]) =>
    getRosterReference(kind, id) === null ? [`${kind} (${id})`] : [],
  );
}

export function createRosterSlot(id: string): PopulatedRosterSlot {
  return {
    id,
    ability: null,
    moves: [null, null, null, null],
    item: null,
    nature: "hardy",
    nickname: "",
    notes: "",
    gender: Dex.species.get(id).gender ?? null,
    shiny: false,
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
  };
}

export function applySlotSpeciesChange(
  roster: Roster,
  slotIndex: number,
  id: string | null,
): Roster {
  if (roster[slotIndex]?.id === id) {
    return roster;
  }
  if (id !== null && getOtherSpecies(roster, slotIndex).includes(Dex.species.get(id).baseSpecies)) {
    return roster;
  }

  const next: Roster = [...roster];
  next[slotIndex] = id === null ? null : createRosterSlot(id);
  return next;
}

export function formatSlotStatSegments(slot: PopulatedRosterSlot): SlotStatSegment[] {
  const nature = Dex.natures.get(slot.nature);
  const plusStat = nature.exists ? nature.plus : undefined;
  const minusStat = nature.exists ? nature.minus : undefined;

  return slotStatOrder.map(([key, label]) => {
    const value = slot[key];
    let modifier: StatModifier = "";
    if (plusStat === key) {
      modifier = "+";
    } else if (minusStat === key) {
      modifier = "−";
    }
    return {
      key,
      text: `${value} ${label}${modifier}`,
      modifier,
    };
  });
}

export function canChooseGender(species: { exists: boolean; gender?: string }): boolean {
  return species.exists && !species.gender;
}

export function getAppearanceMenuOptions(slot: PopulatedRosterSlot) {
  const speciesExists = Dex.species.get(slot.id).exists;
  return [
    {
      value: "standard" as const,
      label: "Standard",
      shiny: false,
      sprite: speciesExists
        ? Sprites.getPokemon(slot.id, {
            gen: "gen5",
            shiny: false,
            gender: slot.gender ?? undefined,
          })
        : null,
    },
    {
      value: "shiny" as const,
      label: "Shiny",
      shiny: true,
      sprite: speciesExists
        ? Sprites.getPokemon(slot.id, {
            gen: "gen5",
            shiny: true,
            gender: slot.gender ?? undefined,
          })
        : null,
    },
  ];
}

export function getPartySlotDisplay(slot: PopulatedRosterSlot) {
  const species = Dex.species.get(slot.id);
  const speciesName = species.exists ? species.name : slot.id;
  const displayName = slot.nickname.trim() || speciesName;

  const sprite = species.exists
    ? Sprites.getPokemon(slot.id, {
        gen: "gen5",
        shiny: slot.shiny,
        gender: slot.gender ?? undefined,
      })
    : null;

  return {
    species,
    speciesName,
    displayName,
    statSegments: formatSlotStatSegments(slot),
    sprite,
  };
}

function getGenderBadge(gender: PopulatedRosterSlot["gender"]): string {
  if (gender === "M") {
    return "♂";
  }
  if (gender === "F") {
    return "♀";
  }
  return "—";
}

function getGenderLabel(gender: PopulatedRosterSlot["gender"]): string {
  if (gender === "M") {
    return "Male";
  }
  if (gender === "F") {
    return "Female";
  }
  return "Unspecified";
}

function SpeciesSpriteSelect({
  slot,
  slotIndex,
  excludedSpecies,
  onChangeSpecies,
  classes,
}: Readonly<{
  slot: RosterSlot;
  slotIndex: number;
  excludedSpecies: readonly string[];
  onChangeSpecies: (id: string | null) => void;
  classes: PartySlotClasses;
}>) {
  const [speciesSearch, setSpeciesSearch] = useState("");
  const combobox = useCombobox({
    onDropdownClose: () => {
      combobox.resetSelectedOption();
      combobox.focusTarget();
      setSpeciesSearch("");
    },
    onDropdownOpen: () => {
      combobox.focusSearchInput();
    },
  });

  const { isPending, isError, data } = useQuery({
    ...pokedexRetrieveOptions({ path: { id: "champions" } }),
    select: getChampionsSpeciesOptions,
  });

  const availableSpecies = data
    ? data.filter(({ baseSpecies }) => !excludedSpecies.includes(baseSpecies))
    : [];
  const normalizedQuery = speciesSearch.trim().toLowerCase();
  const filteredSpecies = normalizedQuery
    ? availableSpecies.filter((option) => option.label.toLowerCase().includes(normalizedQuery))
    : availableSpecies;

  const display = slot ? getPartySlotDisplay(slot) : null;
  const triggerLabel = display
    ? `Change species for slot ${slotIndex + 1} (${display.speciesName})`
    : `Choose species for slot ${slotIndex + 1}`;

  function renderSpeciesOptions() {
    if (isPending) {
      return <Combobox.Empty>Loading Pokémon...</Combobox.Empty>;
    }
    if (isError) {
      return <Combobox.Empty>Unable to load Pokémon</Combobox.Empty>;
    }
    if (filteredSpecies.length > 0) {
      return filteredSpecies.map((option) => (
        <Combobox.Option
          key={option.value}
          value={option.value}
          active={option.value === slot?.id}
          className={classes.selectOption}
        >
          {option.label}
        </Combobox.Option>
      ));
    }
    return <Combobox.Empty>No matching Pokémon</Combobox.Empty>;
  }

  return (
    <Combobox
      store={combobox}
      withinPortal
      width={280}
      position="bottom-start"
      middlewares={{ flip: true, shift: { padding: 12 } }}
      onOptionSubmit={(value) => {
        onChangeSpecies(value === "__clear__" ? null : value);
        combobox.closeDropdown();
      }}
    >
      <Combobox.Target targetType="button">
        <button
          type="button"
          className={classes.slotSpriteSelectTrigger}
          aria-label={triggerLabel}
          aria-haspopup="listbox"
          aria-expanded={combobox.dropdownOpened}
          title={triggerLabel}
          onClick={() => combobox.toggleDropdown()}
        >
          <span className={classes.slotSpriteBox} aria-hidden="true">
            {display?.sprite ? (
              <img
                src={display.sprite.url}
                width={display.sprite.w}
                height={display.sprite.h}
                alt=""
                className={classes.slotSprite}
              />
            ) : (
              <span className={classes.pokeballSocket} />
            )}
          </span>
        </button>
      </Combobox.Target>

      <Combobox.Dropdown className={`${classes.selectDropdown} ${classes.speciesDropdown}`}>
        <Combobox.Search
          value={speciesSearch}
          onChange={(event) => {
            combobox.updateSelectedOptionIndex();
            setSpeciesSearch(event.currentTarget.value);
          }}
          placeholder="Search Pokémon..."
          aria-label={`Search species for slot ${slotIndex + 1}`}
          classNames={{ input: classes.natureSearchInput }}
        />
        <Combobox.Options mah={240} style={{ overflowY: "auto" }}>
          {slot !== null && (
            <Combobox.Option value="__clear__" className={classes.selectOption}>
              Clear slot
            </Combobox.Option>
          )}
          {renderSpeciesOptions()}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}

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
      <div className={`${classes.partySlot} ${classes.partySlotEmpty}`}>
        <SpeciesSpriteSelect
          slot={slot}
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

  const display = getPartySlotDisplay(slot);
  const pointsUsed = getSlotStatTotal(slot);
  const pointsLeft = maxStatPoints - pointsUsed;
  const unavailableReferences = getUnavailableReferences(slot);

  const selectClassNames = {
    input: classes.cardSelectInput,
    dropdown: classes.selectDropdown,
    option: classes.selectOption,
    section: classes.cardSelectSection,
  };

  const moveSelectClassNames = {
    input: classes.cardMoveInput,
    dropdown: classes.selectDropdown,
    option: classes.selectOption,
    section: classes.cardSelectSection,
  };

  const sliderClassNames = {
    root: classes.sliderRoot,
    track: classes.sliderTrack,
    bar: classes.sliderBar,
    thumb: classes.sliderThumb,
  };

  const showGenderMenu = canChooseGender(display.species);
  const genderBadge = getGenderBadge(slot.gender);
  const genderLabel = getGenderLabel(slot.gender);
  const appearanceLabel = slot.shiny ? "Shiny" : "Standard";
  const appearanceOptions = getAppearanceMenuOptions(slot);
  const slotNotes = slot.notes ?? "";
  const hasNotes = slotNotes.trim().length > 0;

  return (
    <div className={`${classes.partySlot} ${classes.partySlotPopulated}`}>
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
          aria-label={`Edit ${display.displayName} notes`}
          title={
            hasNotes
              ? `Edit ${display.displayName} notes (has notes)`
              : `Edit ${display.displayName} notes`
          }
          onClick={() => setNotesModalOpen(true)}
        >
          Notes
        </button>
      </div>

      <div className={classes.slotBody}>
        {unavailableReferences.length > 0 && (
          <Alert color="yellow" role="status" className={classes.slotAlert}>
            Reference data unavailable for: {unavailableReferences.join(", ")}. Saved values
            retained.
          </Alert>
        )}

        <div className={classes.slotHeaderRow}>
          <div className={classes.slotTraitsGroup}>
            {showGenderMenu && (
              <Menu position="bottom-start" withinPortal>
                <Menu.Target>
                  <ActionIcon
                    type="button"
                    variant="default"
                    size="sm"
                    className={classes.slotTraitsButton}
                    aria-label={`Edit ${display.displayName} gender (${genderLabel})`}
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
            )}

            <Menu position="bottom-start" withinPortal>
              <Menu.Target>
                <ActionIcon
                  type="button"
                  variant="default"
                  size="sm"
                  className={`${classes.slotTraitsButton} ${
                    slot.shiny ? classes.slotShinyActive : ""
                  }`}
                  aria-label={`Edit ${display.displayName} appearance (${appearanceLabel})`}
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

        <button
          type="button"
          aria-expanded={skillsExpanded}
          aria-controls={skillsPanelId}
          aria-label={`Toggle ${display.displayName} nature and stat points (${pointsUsed}/${maxStatPoints} points allocated)`}
          className={classes.slotStatsBar}
          onClick={toggleSkillsExpanded}
        >
          {display.statSegments.map((segment) => {
            let modifierClass = "";
            if (segment.modifier === "+") {
              modifierClass = classes.slotStatPlus;
            } else if (segment.modifier === "−") {
              modifierClass = classes.slotStatMinus;
            }

            return (
              <span key={segment.key} className={`${classes.slotStatSegment} ${modifierClass}`}>
                {segment.text}
              </span>
            );
          })}
        </button>

        {skillsExpanded && (
          <div id={skillsPanelId} className={classes.slotSkillsDrawer}>
            <div className={classes.slotSkillsHeader}>
              <div className={classes.fieldGroup}>
                <label htmlFor={natureSelectId} className={classes.slotDrawerLabel}>
                  NATURE
                </label>
                <Select
                  id={natureSelectId}
                  size="xs"
                  classNames={selectClassNames}
                  data={natureOptions}
                  value={slot.nature}
                  searchable
                  allowDeselect={false}
                  onChange={(nature) => {
                    if (nature !== null) {
                      onUpdateSlot((current) => ({ ...current, nature }));
                    }
                  }}
                />
              </div>

              <div className={classes.slotPointsSummary}>
                <div className={classes.slotPointsMeta}>
                  <span>STAT POINTS</span>
                  <span>
                    {pointsUsed}/{maxStatPoints} ({pointsLeft} LEFT)
                  </span>
                </div>
                <div className={classes.pointsTrack}>
                  <div
                    className={`${classes.pointsFill} ${
                      pointsLeft === 0 ? classes.pointsFillFull : ""
                    }`}
                    style={{
                      width: `${Math.min(100, (pointsUsed / maxStatPoints) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className={classes.slotSlidersList}>
              {editorStats.map(([stat, label]) => (
                <div key={stat} className={classes.slotSliderRow}>
                  <div className={classes.slotSliderLabel}>{label}</div>
                  <Slider
                    classNames={sliderClassNames}
                    thumbLabel={`${display.displayName} ${label}`}
                    value={slot[stat]}
                    max={32}
                    onChange={(value) => {
                      onUpdateSlot((current) => applySlotStatChange(current, stat, value));
                    }}
                  />
                  <div className={classes.slotSliderValue}>{slot[stat]}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className={classes.slotMovesGrid}>
          {slot.moves.map((move, moveIndex) => (
            <PokemonMoveSelect
              key={moveIndex}
              aria-label={`${display.displayName} move ${moveIndex + 1}`}
              placeholder="—"
              size="xs"
              classNames={moveSelectClassNames}
              pokemon={slot.id}
              value={move?.id ?? null}
              excludedMoveIds={getOtherMoveIds(slot.moves, moveIndex)}
              searchable
              onChange={(id) => {
                onUpdateSlot((current) => {
                  if (id !== null && getOtherMoveIds(current.moves, moveIndex).includes(id)) {
                    return current;
                  }
                  const moves: typeof current.moves = [...current.moves];
                  moves[moveIndex] = id === null ? null : { id };
                  return { ...current, moves };
                });
              }}
            />
          ))}
        </div>
      </div>

      <Modal
        opened={notesOpen}
        onClose={() => setNotesModalOpen(false)}
        title={`${display.displayName.toUpperCase()} NOTES`}
        size="md"
        centered
      >
        <Stack gap="sm">
          <Textarea
            label="Pokémon notes"
            placeholder={`Add matchup notes, stat reasoning, or move choices for ${display.displayName}...`}
            maxLength={maxNotesLength}
            value={slotNotes}
            autosize
            minRows={6}
            maxRows={14}
            classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
            onChange={(event) => {
              const notes = event.currentTarget.value;
              onUpdateSlot((current) => ({ ...current, notes }));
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
            <Button type="button" variant="default" onClick={() => setNotesModalOpen(false)}>
              Close
            </Button>
          </div>
        </Stack>
      </Modal>
    </div>
  );
}
