import assert from "node:assert/strict";
import { test } from "node:test";
import {
  itemAttributeRetrieveOptions,
  itemCategoryRetrieveOptions,
  pokedexRetrieveOptions,
  pokemonRetrieveOptions,
} from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import type {
  ItemAttributeDetail,
  ItemCategoryDetail,
  PokedexDetail,
  PokemonDetail,
} from "#vgclaw/clients/pokeapi/types.gen.ts";
import {
  applySlotSpeciesChange,
  applySlotStatChange,
  canChooseGender,
  createRosterSlot,
  formatSlotStatSegments,
  getAppearanceMenuOptions,
  getOtherMoveIds,
  getOtherSpecies,
  getPartySlotDisplay,
  getUnavailableReferences,
  PartySlotCard,
  type PartySlotClasses,
} from "#vgclaw/components/teams/PartySlotCard.tsx";
import { maxStatPoints, type Roster, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const testClasses: PartySlotClasses = {
  partySlot: "partySlot",
  partySlotPopulated: "partySlotPopulated",
  partySlotEmpty: "partySlotEmpty",
  slotSpriteSelectTrigger: "slotSpriteSelectTrigger",
  slotMediaColumn: "slotMediaColumn",
  slotNotesButton: "slotNotesButton",
  slotEmptyBody: "slotEmptyBody",
  slotSpriteBox: "slotSpriteBox",
  slotSprite: "slotSprite",
  pokeballSocket: "pokeballSocket",
  slotBody: "slotBody",
  slotAlert: "slotAlert",
  slotHeaderRow: "slotHeaderRow",
  slotTraitsGroup: "slotTraitsGroup",
  slotTraitsButton: "slotTraitsButton",
  slotShinyActive: "slotShinyActive",
  appearanceMenuSprite: "appearanceMenuSprite",
  slotNicknameInput: "slotNicknameInput",
  slotName: "slotName",
  slotGearStack: "slotGearStack",
  cardSelectInput: "cardSelectInput",
  cardMoveInput: "cardMoveInput",
  cardSelectSection: "cardSelectSection",
  selectInput: "selectInput",
  selectDropdown: "selectDropdown",
  selectOption: "selectOption",
  speciesDropdown: "speciesDropdown",
  natureSearchInput: "natureSearchInput",
  fieldGroup: "fieldGroup",
  fieldLabel: "fieldLabel",
  slotStatsBar: "slotStatsBar",
  slotStatSegment: "slotStatSegment",
  slotStatPlus: "slotStatPlus",
  slotStatMinus: "slotStatMinus",
  slotSkillsDrawer: "slotSkillsDrawer",
  slotSkillsHeader: "slotSkillsHeader",
  slotDrawerLabel: "slotDrawerLabel",
  slotPointsSummary: "slotPointsSummary",
  slotPointsMeta: "slotPointsMeta",
  pointsTrack: "pointsTrack",
  pointsFill: "pointsFill",
  pointsFillFull: "pointsFillFull",
  slotSlidersList: "slotSlidersList",
  slotSliderRow: "slotSliderRow",
  slotSliderLabel: "slotSliderLabel",
  slotSliderValue: "slotSliderValue",
  sliderRoot: "sliderRoot",
  sliderTrack: "sliderTrack",
  sliderBar: "sliderBar",
  sliderThumb: "sliderThumb",
  slotMovesGrid: "slotMovesGrid",
  slotEmptyHint: "slotEmptyHint",
};

function createSeededClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } },
  });

  const pokedex: PokedexDetail = {
    id: 1,
    name: "champions",
    descriptions: [],
    is_main_series: false,
    names: [],
    pokemon_entries: [
      {
        entry_number: 1,
        pokemon_species: {
          name: "feraligatr",
          url: "https://pokeapi.co/api/v2/pokemon-species/160/",
        },
      },
      {
        entry_number: 2,
        pokemon_species: { name: "pikachu", url: "https://pokeapi.co/api/v2/pokemon-species/25/" },
      },
    ],
    region: null,
    version_groups: [],
  };
  client.setQueryData(pokedexRetrieveOptions({ path: { id: "champions" } }).queryKey, pokedex);

  const detail: PokemonDetail = {
    id: 160,
    name: "feraligatr",
    abilities: [
      {
        slot: 1,
        ability: { name: "torrent", url: "https://pokeapi.co/api/v2/ability/67/" },
      },
      {
        slot: 3,
        ability: { name: "sheer-force", url: "https://pokeapi.co/api/v2/ability/125/" },
      },
    ],
    past_abilities: [],
    forms: [],
    game_indices: [],
    held_items: [],
    location_area_encounters: "",
    moves: ["protect", "liquidation", "double-edge", "dragon-dance", "ice-punch"].map(
      (name, index) => ({
        move: { name, url: `https://pokeapi.co/api/v2/move/${index + 1}/` },
        version_group_details: [],
      }),
    ),
    species: { name: "feraligatr", url: "https://pokeapi.co/api/v2/pokemon-species/160/" },
    sprites: {
      front_default: null,
      front_shiny: null,
      front_female: null,
      front_shiny_female: null,
      back_default: null,
      back_shiny: null,
      back_female: null,
      back_shiny_female: null,
    },
    cries: { latest: null, legacy: null },
    stats: [],
    past_stats: [],
    types: [],
    past_types: [],
  };
  client.setQueryData(pokemonRetrieveOptions({ path: { id: "feraligatr" } }).queryKey, detail);

  const holdable: ItemAttributeDetail = {
    id: 5,
    name: "holdable",
    descriptions: [],
    items: [{ name: "life-orb", url: "https://pokeapi.co/api/v2/item/247/" }],
    names: [],
  };
  const holdableActive: ItemAttributeDetail = {
    id: 6,
    name: "holdable-active",
    descriptions: [],
    items: [{ name: "sitrus-berry", url: "https://pokeapi.co/api/v2/item/135/" }],
    names: [],
  };
  const megaStones: ItemCategoryDetail = {
    id: 44,
    name: "mega-stones",
    items: [],
    names: [],
    pocket: { name: "misc", url: "https://pokeapi.co/api/v2/item-pocket/1/" },
  };
  client.setQueryData(
    itemAttributeRetrieveOptions({ path: { id: "holdable" } }).queryKey,
    holdable,
  );
  client.setQueryData(
    itemAttributeRetrieveOptions({ path: { id: "holdable-active" } }).queryKey,
    holdableActive,
  );
  client.setQueryData(
    itemCategoryRetrieveOptions({ path: { id: "mega-stones" } }).queryKey,
    megaStones,
  );

  return client;
}

function render(client: QueryClient, element: ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MantineProvider env="test">{element}</MantineProvider>
    </QueryClientProvider>,
  );
}

const feraligatrSlot: NonNullable<RosterSlot> = {
  id: "feraligatr",
  ability: { id: "sheerforce" },
  item: { id: "lifeorb" },
  moves: [{ id: "protect" }, { id: "liquidation" }, { id: "doubleedge" }, { id: "dragondance" }],
  nature: "adamant",
  nickname: "",
  gender: "M",
  shiny: false,
  hp: 32,
  atk: 18,
  def: 0,
  spa: 0,
  spd: 0,
  spe: 16,
};

test("formatSlotStatSegments renders all six stats in stable order including zeros and nature modifiers", () => {
  const segments = formatSlotStatSegments(feraligatrSlot);
  assert.deepEqual(
    segments.map((segment) => segment.text),
    ["32 HP", "18 ATK+", "0 DEF", "0 SPA−", "0 SPD", "16 SPE"],
  );
  assert.equal(segments[1]?.modifier, "+");
  assert.equal(segments[3]?.modifier, "−");
});

test("applySlotStatChange enforces maxStatPoints budget and 0..32 per-stat bounds", () => {
  // feraligatrSlot already has 32 + 18 + 16 = 66 points (0 remaining)
  const capped = applySlotStatChange(feraligatrSlot, "def", 10);
  assert.equal(capped.def, 0);

  // Lowering atk by 8 frees 8 points; raising def by 12 clamps to 8
  const lowered = applySlotStatChange(feraligatrSlot, "atk", 10);
  assert.equal(lowered.atk, 10);
  const raised = applySlotStatChange(lowered, "def", 12);
  assert.equal(raised.def, 8);

  // Per-stat cap of 32 is enforced even with budget available
  const zeroed: NonNullable<RosterSlot> = {
    ...feraligatrSlot,
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
  };
  assert.equal(applySlotStatChange(zeroed, "hp", 40).hp, 32);
  assert.equal(applySlotStatChange(feraligatrSlot, "hp", -5).hp, 0);
});

test("applySlotSpeciesChange creates defaults, preserves same species, enforces species clause, and clears", () => {
  const baseRoster: Roster = [feraligatrSlot, null, null, null, null, null];

  const same = applySlotSpeciesChange(baseRoster, 0, "feraligatr");
  assert.equal(same, baseRoster);

  const duplicate = applySlotSpeciesChange(baseRoster, 1, "feraligatr");
  assert.equal(duplicate, baseRoster);

  const added = applySlotSpeciesChange(baseRoster, 1, "pikachu");
  assert.equal(added[1]?.id, "pikachu");
  assert.equal(added[1]?.nature, "hardy");
  assert.equal(added[1]?.hp, 0);

  const cleared = applySlotSpeciesChange(added, 1, null);
  assert.equal(cleared[1], null);
  assert.deepEqual(getOtherSpecies(added, 1), ["Feraligatr"]);
});

test("getOtherMoveIds excludes current move index for duplicate prevention", () => {
  assert.deepEqual(getOtherMoveIds(feraligatrSlot.moves, 1), [
    "protect",
    "doubleedge",
    "dragondance",
  ]);
});

test("PartySlotCard renders two separate gender and appearance ActionIcons left of nickname", () => {
  const client = createSeededClient();
  const html = render(
    client,
    <PartySlotCard
      slot={feraligatrSlot}
      slotIndex={0}
      excludedSpecies={[]}
      onChangeSpecies={() => {}}
      onUpdateSlot={() => {}}
      classes={testClasses}
    />,
  );

  // Outer element is div, not button, with no active/cursor styling
  assert.ok(html.includes('<div class="partySlot partySlotPopulated">'));
  assert.equal(html.includes("▶"), false);
  // Uses the static gen5 sprite (animated sprites were removed from the editor)
  const display = getPartySlotDisplay(feraligatrSlot);
  assert.ok(display.sprite);
  assert.ok(display.sprite.url.includes("gen5/feraligatr.png"));
  assert.ok(html.includes(display.sprite.url));
  // Gender and Appearance ActionIcons sit before nickname input
  const genderIdx = html.indexOf('aria-label="Edit Feraligatr gender (Male)"');
  const appearanceIdx = html.indexOf('aria-label="Edit Feraligatr appearance (Standard)"');
  const nicknameIdx = html.indexOf('aria-label="Slot 1 nickname"');
  assert.ok(
    genderIdx !== -1 &&
      appearanceIdx !== -1 &&
      nicknameIdx !== -1 &&
      genderIdx < appearanceIdx &&
      appearanceIdx < nicknameIdx,
  );
  assert.ok(html.includes("♂"));
  assert.ok(html.includes("☆"));
  // Stat bar is a disclosure button with aria-expanded and aria-controls; drawer closed by default
  assert.ok(
    html.includes('aria-label="Toggle Feraligatr nature and stat points (66/66 points allocated)"'),
  );
  assert.ok(html.includes('aria-expanded="false"'));
  assert.ok(html.includes("aria-controls="));
  assert.equal(html.includes("slotSkillsDrawer"), false);
  // Ensure no <input> is nested inside a <button>
  assert.equal(/<button[^>]*>(?:(?!<\/button>)[\s\S])*?<input/.test(html), false);
});

test("PartySlotCard omits gender ActionIcon for fixed-sex or genderless species while keeping appearance", () => {
  const client = createSeededClient();
  assert.equal(canChooseGender({ exists: true, gender: "" }), true);
  assert.equal(canChooseGender({ exists: true, gender: "M" }), false);
  assert.equal(canChooseGender({ exists: true, gender: "N" }), false);
  assert.equal(canChooseGender({ exists: false, gender: "" }), false);

  const genderlessSlot: NonNullable<RosterSlot> = {
    ...feraligatrSlot,
    id: "metagross",
    gender: "N",
    shiny: true,
  };

  const html = render(
    client,
    <PartySlotCard
      slot={genderlessSlot}
      slotIndex={1}
      excludedSpecies={[]}
      onChangeSpecies={() => {}}
      onUpdateSlot={() => {}}
      classes={testClasses}
    />,
  );

  assert.equal(html.includes("gender ("), false);
  assert.ok(html.includes('aria-label="Edit Metagross appearance (Shiny)"'));
  assert.ok(html.includes("★"));
});

test("getAppearanceMenuOptions returns standard and shiny sprites and handles unknown species", () => {
  const options = getAppearanceMenuOptions(feraligatrSlot);
  assert.equal(options.length, 2);
  assert.equal(options[0]?.label, "Standard");
  assert.equal(options[0]?.shiny, false);
  assert.ok(options[0]?.sprite?.url.includes("feraligatr"));
  assert.equal(options[1]?.label, "Shiny");
  assert.equal(options[1]?.shiny, true);
  assert.ok(options[1]?.sprite?.url.includes("shiny"));

  const unknownOptions = getAppearanceMenuOptions({ ...feraligatrSlot, id: "missingspecies999" });
  assert.equal(unknownOptions[0]?.sprite, null);
  assert.equal(unknownOptions[1]?.sprite, null);
});

test("PartySlotCard renders unavailable reference warning inside affected card and shiny star", () => {
  const client = createSeededClient();
  const brokenSlot: NonNullable<RosterSlot> = {
    ...feraligatrSlot,
    nickname: "Chomper",
    gender: "F",
    shiny: true,
    item: { id: "missingitem999" },
  };

  assert.deepEqual(getUnavailableReferences(brokenSlot), ["item (missingitem999)"]);

  const html = render(
    client,
    <PartySlotCard
      slot={brokenSlot}
      slotIndex={2}
      excludedSpecies={[]}
      onChangeSpecies={() => {}}
      onUpdateSlot={() => {}}
      classes={testClasses}
    />,
  );

  assert.ok(html.includes("♀"));
  assert.ok(html.includes("★"));
  assert.ok(html.includes("Reference data unavailable for: item (missingitem999)."));
});

test("PartySlotCard renders empty slot with direct species sprite Select and no selection button", () => {
  const client = createSeededClient();
  const html = render(
    client,
    <PartySlotCard
      slot={null}
      slotIndex={1}
      excludedSpecies={[]}
      onChangeSpecies={() => {}}
      onUpdateSlot={() => {}}
      classes={testClasses}
    />,
  );

  assert.ok(html.includes('<div class="partySlot partySlotEmpty">'));
  assert.ok(html.includes('aria-label="Choose species for slot 2"'));
  assert.equal(html.includes("aria-pressed"), false);
  assert.equal(html.includes("Select slot 2: Empty slot"), false);
  assert.equal(html.includes("▶"), false);
  assert.ok(html.includes("slotEmptyBody"));
  assert.ok(html.includes("EMPTY SLOT"));
  assert.ok(html.includes(`0/${maxStatPoints} PTS`));
  assert.ok(html.includes("pokeballSocket"));
  assert.equal(html.includes("slotNotesButton"), false);
});

test("createRosterSlot initializes notes to empty string", () => {
  const created = createRosterSlot("pikachu");
  assert.equal(created.notes, "");
});

test("PartySlotCard renders Notes button on populated slots and marks non-empty notes", () => {
  const client = createSeededClient();
  const withoutNotesHtml = render(
    client,
    <PartySlotCard
      slot={feraligatrSlot}
      slotIndex={0}
      excludedSpecies={[]}
      onChangeSpecies={() => {}}
      onUpdateSlot={() => {}}
      classes={testClasses}
    />,
  );

  assert.ok(withoutNotesHtml.includes('class="slotNotesButton"'));
  assert.ok(withoutNotesHtml.includes('aria-label="Edit Feraligatr notes"'));
  assert.equal(withoutNotesHtml.includes('data-has-notes="true"'), false);

  const withNotesHtml = render(
    client,
    <PartySlotCard
      slot={{ ...feraligatrSlot, notes: "Lead vs rain teams" }}
      slotIndex={0}
      excludedSpecies={[]}
      onChangeSpecies={() => {}}
      onUpdateSlot={() => {}}
      classes={testClasses}
    />,
  );

  assert.ok(withNotesHtml.includes('data-has-notes="true"'));
});
