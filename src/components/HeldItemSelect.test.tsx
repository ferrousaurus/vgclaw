import assert from "node:assert/strict";
import { test } from "node:test";
import {
  itemAttributeRetrieveOptions,
  itemCategoryRetrieveOptions,
  pokemonRetrieveOptions,
} from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import type { PokemonDetail } from "#vgclaw/clients/pokeapi/types.gen.ts";
import HeldItemSelect from "#vgclaw/components/HeldItemSelect.tsx";
import PokemonAbilitySelect from "#vgclaw/components/PokemonAbilitySelect.tsx";
import PokemonMoveSelect from "#vgclaw/components/PokemonMoveSelect.tsx";
import { SELECT_ERROR_PLACEHOLDER } from "#vgclaw/components/select-retry.ts";
import { importRoster } from "#vgclaw/lib/teams/showdown.ts";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const sitrusBerry = { name: "sitrus-berry", url: "https://pokeapi.co/api/v2/item/158/" };
const leftovers = { name: "leftovers", url: "https://pokeapi.co/api/v2/item/211/" };
const leftoversDuplicate = { name: "leftovers", url: "https://pokeapi.co/api/v2/item/211-dup/" };
const venusaurite = { name: "venusaurite", url: "https://pokeapi.co/api/v2/item/659/" };
const unknownItem = { name: "feraligatrite", url: "https://pokeapi.co/api/v2/item/999/" };

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } },
  });
}

function seedPokemon(client: QueryClient, abilityNames: string[], moveNames: string[]) {
  const detail: PokemonDetail = {
    id: 160,
    name: "feraligatr",
    abilities: abilityNames.map((name, slot) => ({
      slot,
      ability: { name, url: `https://pokeapi.co/api/v2/ability/${slot + 1}/` },
    })),
    past_abilities: [],
    forms: [],
    game_indices: [],
    held_items: [],
    location_area_encounters: "",
    moves: moveNames.map((name, index) => ({
      move: { name, url: `https://pokeapi.co/api/v2/move/${index + 1}/` },
      version_group_details: [],
    })),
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
}

function seedItems(
  client: QueryClient,
  {
    holdable = [],
    holdableActive = [],
    megaStones = [],
  }: {
    holdable?: (typeof leftovers)[];
    holdableActive?: (typeof leftovers)[];
    megaStones?: (typeof leftovers)[];
  },
) {
  client.setQueryData(itemAttributeRetrieveOptions({ path: { id: "holdable" } }).queryKey, {
    id: 5,
    name: "holdable",
    descriptions: [],
    names: [],
    items: holdable,
  });
  client.setQueryData(itemAttributeRetrieveOptions({ path: { id: "holdable-active" } }).queryKey, {
    id: 4,
    name: "holdable-active",
    descriptions: [],
    names: [],
    items: holdableActive,
  });
  client.setQueryData(itemCategoryRetrieveOptions({ path: { id: "mega-stones" } }).queryKey, {
    id: 45,
    name: "mega-stones",
    names: [],
    pocket: { name: "battle", url: "https://pokeapi.co/api/v2/item-pocket/7/" },
    items: megaStones,
  });
}

function render(client: QueryClient, element: ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MantineProvider env="test">{element}</MantineProvider>
    </QueryClientProvider>,
  );
}

function hiddenInputValue(html: string) {
  const match = html.match(/<input type="hidden" value="(?<value>[^"]*)"\/>/);
  assert.ok(match, "the select must render a hidden input");
  return match.groups?.value ?? "";
}

function optionValues(html: string) {
  return [...html.matchAll(/<div[^>]*data-combobox-option="true"[^>]*>/g)]
    .map(([tag]) => tag.match(/value="(?<value>[^"]+)"/)?.groups?.value)
    .filter((value): value is string => value !== undefined);
}

test("held items include active berries, ordinary held items, and Mega Stones with canonical ids", () => {
  const client = createClient();
  seedItems(client, {
    holdable: [leftovers, unknownItem],
    holdableActive: [sitrusBerry, leftoversDuplicate],
    megaStones: [venusaurite],
  });

  for (const [id, label] of [
    ["sitrusberry", "Sitrus Berry"],
    ["leftovers", "Leftovers"],
    ["venusaurite", "Venusaurite"],
  ] as const) {
    const html = render(client, <HeldItemSelect value={id} searchable clearable />);
    assert.ok(html.includes(`value="${label}"`), `${label} must display for its canonical id`);
    assert.equal(hiddenInputValue(html), id, "Persist the canonical Dex item id");
    assert.ok(!html.includes("pokeapi.co"), "Never emit PokeAPI URLs as option values");
  }

  const html = render(
    client,
    <HeldItemSelect value="leftovers" searchable clearable dropdownOpened />,
  );
  assert.deepEqual([...optionValues(html)].sort(), ["leftovers", "sitrusberry", "venusaurite"]);
  assert.ok(html.includes(">Sitrus Berry<"));
  assert.ok(html.includes(">Leftovers<"));
  assert.ok(html.includes(">Venusaurite<"));
  assert.ok(!html.includes(">Feraligatrite<"), "Unknown Dex items must be excluded");
  assert.ok(!html.includes("pokeapi.co"), "Never emit PokeAPI URLs as option values");
  client.clear();
});

test("held item selection displays even when it is absent from fetched options", () => {
  const client = createClient();
  seedItems(client, { holdable: [leftovers] });

  const html = render(client, <HeldItemSelect value="choiceband" searchable clearable />);
  assert.ok(html.includes('value="Choice Band"'));
  assert.equal(hiddenInputValue(html), "choiceband");
  client.clear();
});

test("retained unknown canonical item stays visible and disabled", () => {
  const client = createClient();
  seedItems(client, { holdable: [leftovers] });

  const html = render(client, <HeldItemSelect value="unknownitem" dropdownOpened />);
  assert.ok(html.includes('value="Unrecognized item (unknownitem)"'));
  assert.equal(hiddenInputValue(html), "unknownitem");
  assert.ok(html.includes("disabled"));
  client.clear();
});

test("imported roster references display canonical labels in all selectors", () => {
  const roster = importRoster("Feraligatr @ Leftovers\nAbility: Sheer Force\n- Waterfall");
  const [slot] = roster;
  assert.ok(slot, "the imported roster must have a slot");

  const client = createClient();
  seedItems(client, { holdable: [leftovers] });
  seedPokemon(client, ["torrent", "sheer-force"], ["waterfall", "tackle"]);

  const abilityHtml = render(
    client,
    <PokemonAbilitySelect pokemon={slot.id} value={slot.ability?.id ?? null} />,
  );
  assert.equal(slot.ability?.id, "sheerforce");
  assert.ok(abilityHtml.includes('value="Sheer Force"'));
  assert.equal(hiddenInputValue(abilityHtml), "sheerforce");

  const itemHtml = render(
    client,
    <HeldItemSelect value={slot.item?.id ?? null} searchable clearable />,
  );
  assert.equal(slot.item?.id, "leftovers");
  assert.ok(itemHtml.includes('value="Leftovers"'));
  assert.equal(hiddenInputValue(itemHtml), "leftovers");

  const moveHtml = render(
    client,
    <PokemonMoveSelect pokemon={slot.id} value={slot.moves[0]?.id ?? null} />,
  );
  assert.equal(slot.moves[0]?.id, "waterfall");
  assert.ok(moveHtml.includes('value="Waterfall"'));
  assert.equal(hiddenInputValue(moveHtml), "waterfall");

  assert.ok(!abilityHtml.includes("pokeapi.co"));
  assert.ok(!itemHtml.includes("pokeapi.co"));
  assert.ok(!moveHtml.includes("pokeapi.co"));
  client.clear();
});

test("held item selection stays visible while loading", () => {
  const client = createClient();

  const html = render(client, <HeldItemSelect value="leftovers" searchable clearable />);
  assert.ok(html.includes("Loading..."));
  assert.ok(html.includes('value="Leftovers"'));
  assert.equal(hiddenInputValue(html), "leftovers");
  client.clear();
});

test("held item reference queries freeze client-side cache policy", () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: false, retryOnMount: false } },
  });
  seedItems(client, { holdable: [leftovers] });

  render(client, <HeldItemSelect value="leftovers" searchable clearable />);

  for (const options of [
    itemAttributeRetrieveOptions({ path: { id: "holdable" } }),
    itemAttributeRetrieveOptions({ path: { id: "holdable-active" } }),
    itemCategoryRetrieveOptions({ path: { id: "mega-stones" } }),
  ]) {
    const query = client.getQueryCache().find({ queryKey: options.queryKey });
    assert.ok(query, "the rendered select must register its reference queries");
    const { staleTime, refetchOnWindowFocus } = query.options as {
      staleTime?: number;
      refetchOnWindowFocus?: boolean;
    };
    assert.equal(staleTime, Infinity);
    assert.equal(refetchOnWindowFocus, false);
  }
  client.clear();
});

test("held item selection stays visible on error", async () => {
  const client = createClient();
  const options = itemAttributeRetrieveOptions({ path: { id: "holdable" } });
  await client
    .fetchQuery({
      queryKey: options.queryKey,
      queryFn: () => Promise.reject(new Error("offline")),
    })
    .catch(() => {});

  const html = render(client, <HeldItemSelect value="leftovers" searchable clearable />);
  assert.ok(html.includes(SELECT_ERROR_PLACEHOLDER.replaceAll("'", "&#x27;")));
  assert.ok(!html.includes("Error: Error: offline"));
  assert.ok(html.includes('value="Leftovers"'));
  assert.equal(hiddenInputValue(html), "leftovers");
  client.clear();
});
