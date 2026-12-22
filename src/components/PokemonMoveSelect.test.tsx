import assert from "node:assert/strict";
import { test } from "node:test";
import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import type { PokemonDetail } from "#vgclaw/clients/pokeapi/types.gen.ts";
import PokemonMoveSelect from "#vgclaw/components/PokemonMoveSelect.tsx";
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

function seedMoves(client: QueryClient, moveNames: string[]) {
  const detail: PokemonDetail = {
    id: 25,
    name: "pikachu",
    abilities: [],
    past_abilities: [],
    forms: [],
    game_indices: [],
    held_items: [],
    location_area_encounters: "",
    moves: moveNames.map((name, index) => ({
      move: { name, url: `https://pokeapi.co/api/v2/move/${index + 1}/` },
      version_group_details: [],
    })),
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

test("move options emit canonical Dex ids and dedupe duplicate API resources", () => {
  const client = createClient();
  seedMoves(client, ["tackle", "hydro-pump", "tackle", "shadow-ball", "not-a-move"]);

  const html = render(
    client,
    <PokemonMoveSelect pokemon="pikachu" value="hydropump" dropdownOpened />,
  );
  assert.deepEqual([...optionValues(html)].sort(), ["hydropump", "shadowball", "tackle"]);
  assert.ok(html.includes('value="Hydro Pump"'));
  assert.ok(html.includes(">Tackle<"));
  assert.ok(html.includes(">Shadow Ball<"));
  assert.ok(!html.includes(">Not A Move<"));
  assert.equal(hiddenInputValue(html), "hydropump");
  assert.ok(!html.includes("pokeapi.co"), "Never emit PokeAPI URLs as option values");
  client.clear();
});

test("imported canonical move displays its label", () => {
  const client = createClient();
  seedMoves(client, ["tackle"]);

  const html = render(client, <PokemonMoveSelect pokemon="pikachu" value="tackle" />);
  assert.ok(html.includes('value="Tackle"'));
  assert.equal(hiddenInputValue(html), "tackle");
  assert.ok(!html.includes("pokeapi.co"));
  client.clear();
});

test("move selection displays even when it is absent from fetched options", () => {
  const client = createClient();
  seedMoves(client, ["tackle"]);

  const html = render(client, <PokemonMoveSelect pokemon="pikachu" value="hydropump" />);
  assert.ok(html.includes('value="Hydro Pump"'));
  assert.equal(hiddenInputValue(html), "hydropump");
  client.clear();
});

test("excluded canonical moves are absent for other selects", () => {
  const client = createClient();
  seedMoves(client, ["tackle", "hydro-pump", "shadow-ball"]);

  const html = render(
    client,
    <PokemonMoveSelect
      pokemon="pikachu"
      value="tackle"
      excludedMoveIds={["hydropump"]}
      dropdownOpened
    />,
  );
  assert.deepEqual([...optionValues(html)].sort(), ["shadowball", "tackle"]);
  assert.ok(html.includes(">Tackle<"));
  assert.ok(html.includes(">Shadow Ball<"));
  assert.ok(!html.includes(">Hydro Pump<"));
  assert.equal(hiddenInputValue(html), "tackle");
  client.clear();
});

test("existing selected duplicate move remains visible while excluded", () => {
  const client = createClient();
  seedMoves(client, ["tackle", "hydro-pump", "shadow-ball"]);

  const html = render(
    client,
    <PokemonMoveSelect
      pokemon="pikachu"
      value="hydropump"
      excludedMoveIds={["hydropump"]}
      dropdownOpened
    />,
  );
  assert.deepEqual([...optionValues(html)].sort(), ["hydropump", "shadowball", "tackle"]);
  assert.ok(html.includes('value="Hydro Pump"'));
  assert.equal(hiddenInputValue(html), "hydropump");
  client.clear();
});

test("retained unknown canonical move stays visible and disabled", () => {
  const client = createClient();
  seedMoves(client, ["tackle"]);

  const html = render(
    client,
    <PokemonMoveSelect pokemon="pikachu" value="bogusmove" dropdownOpened />,
  );
  assert.ok(html.includes('value="Unrecognized move (bogusmove)"'));
  assert.equal(hiddenInputValue(html), "bogusmove");
  assert.ok(html.includes("disabled"));
  client.clear();
});

test("move selection stays visible while loading", () => {
  const client = createClient();

  const html = render(client, <PokemonMoveSelect pokemon="pikachu" value="tackle" />);
  assert.ok(html.includes("Loading..."));
  assert.ok(html.includes('value="Tackle"'));
  assert.equal(hiddenInputValue(html), "tackle");
  client.clear();
});

test("move selection stays visible on error", async () => {
  const client = createClient();
  const options = pokemonRetrieveOptions({ path: { id: "pikachu" } });
  await client
    .fetchQuery({
      queryKey: options.queryKey,
      queryFn: () => Promise.reject(new Error("offline")),
    })
    .catch(() => {});

  const html = render(client, <PokemonMoveSelect pokemon="pikachu" value="tackle" />);
  assert.ok(html.includes(SELECT_ERROR_PLACEHOLDER.replaceAll("'", "&#x27;")));
  assert.ok(!html.includes("Error: Error: offline"));
  assert.ok(html.includes('value="Tackle"'));
  assert.equal(hiddenInputValue(html), "tackle");
  client.clear();
});
