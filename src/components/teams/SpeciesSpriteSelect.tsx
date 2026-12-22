import { pokedexRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import {
  getPartySlotDisplay,
  type PartySlotClasses,
} from "#vgclaw/components/teams/party-slot-helpers.ts";
import { getChampionsSpeciesOptions } from "#vgclaw/lib/teams/champions-species.ts";
import type { RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { Combobox, useCombobox } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

export default function SpeciesSpriteSelect({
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
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const excludedSpeciesSet = new Set(excludedSpecies);
  const availableSpecies = data
    ? data.filter(({ baseSpecies }) => !excludedSpeciesSet.has(baseSpecies))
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
