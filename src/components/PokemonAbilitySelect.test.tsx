import assert from "node:assert/strict";
import { test } from "node:test";
import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import type { PokemonDetail } from "#vgclaw/clients/pokeapi/types.gen.ts";
import PokemonAbilitySelect from "#vgclaw/components/PokemonAbilitySelect.tsx";
import { SELECT_ERROR_PLACEHOLDER } from "#vgclaw/components/select-retry.ts";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } },
  });
}

function seedAbilities(client: QueryClient, abilityNames: string[]) {
  const detail: PokemonDetail = {
    id: 25,
    name: "pikachu",
    abilities: abilityNames.map((name, slot) => ({
      slot,
      ability: { name, url: `https://pokeapi.co/api/v2/ability/${slot + 1}/` },
    })),
    past_abilities: [],
    forms: [],
    game_indices: [],
    held_items: [],
    location_area_encounters: "",
    moves: [],
    species: { name: "pikachu", url: "https://pokeapi.co/api/v2/pokemon-species/25/" },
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
  client.setQueryData(pokemonRetrieveOptions({ path: { id: "pikachu" } }).queryKey, detail);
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

test("ability options emit canonical Dex ids and dedupe duplicate API resources", () => {
  const client = createClient();
  seedAbilities(client, ["overgrow", "blaze", "overgrow", "not-an-ability"]);

  const html = render(
    client,
    <PokemonAbilitySelect pokemon="pikachu" value="blaze" dropdownOpened />,
  );
  assert.deepEqual([...optionValues(html)].sort(), ["blaze", "overgrow"]);
  assert.ok(html.includes('value="Blaze"'));
  assert.ok(html.includes(">Overgrow<"));
  assert.ok(!html.includes(">Not An Ability<"));
  assert.equal(hiddenInputValue(html), "blaze");
  assert.ok(!html.includes("pokeapi.co"), "Never emit PokeAPI URLs as option values");
  client.clear();
});

test("imported canonical ability displays its label", () => {
  const client = createClient();
  seedAbilities(client, ["overgrow"]);

  const html = render(client, <PokemonAbilitySelect pokemon="pikachu" value="overgrow" />);
  assert.ok(html.includes('value="Overgrow"'));
  assert.equal(hiddenInputValue(html), "overgrow");
  assert.ok(!html.includes("pokeapi.co"));
  client.clear();
});

test("ability selection displays even when it is absent from fetched options", () => {
  const client = createClient();
  seedAbilities(client, ["overgrow"]);

  const html = render(client, <PokemonAbilitySelect pokemon="pikachu" value="blaze" />);
  assert.ok(html.includes('value="Blaze"'));
  assert.equal(hiddenInputValue(html), "blaze");
  client.clear();
});

test("retained unknown canonical ability stays visible and disabled", () => {
  const client = createClient();
  seedAbilities(client, ["overgrow"]);

  const html = render(
    client,
    <PokemonAbilitySelect pokemon="pikachu" value="bogusability" dropdownOpened />,
  );
  assert.ok(html.includes('value="Unrecognized ability (bogusability)"'));
  assert.equal(hiddenInputValue(html), "bogusability");
  assert.ok(html.includes("disabled"));
  client.clear();
});

test("ability selection stays visible while loading", () => {
  const client = createClient();

  const html = render(client, <PokemonAbilitySelect pokemon="pikachu" value="overgrow" />);
  assert.ok(html.includes("Loading..."));
  assert.ok(html.includes('value="Overgrow"'));
  assert.equal(hiddenInputValue(html), "overgrow");
  client.clear();
});

test("ability selection stays visible on error", async () => {
  const client = createClient();
  const options = pokemonRetrieveOptions({ path: { id: "pikachu" } });
  await client
    .fetchQuery({
      queryKey: options.queryKey,
      queryFn: () => Promise.reject(new Error("offline")),
    })
    .catch(() => {});

  const html = render(client, <PokemonAbilitySelect pokemon="pikachu" value="overgrow" />);
  assert.ok(html.includes(SELECT_ERROR_PLACEHOLDER.replaceAll("'", "&#x27;")));
  assert.ok(!html.includes("Error: Error: offline"));
  assert.ok(html.includes('value="Overgrow"'));
  assert.equal(hiddenInputValue(html), "overgrow");
  client.clear();
});
