import assert from "node:assert/strict";
import { test } from "node:test";
import { pokedexRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import type { PokedexDetail } from "#vgclaw/clients/pokeapi/types.gen.ts";
import PokemonSelect from "#vgclaw/components/PokemonSelect.tsx";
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

function seedSpecies(client: QueryClient, speciesNames: string[]) {
  const detail: PokedexDetail = {
    id: 1,
    name: "champions",
    descriptions: [],
    names: [],
    pokemon_entries: speciesNames.map((name, index) => ({
      entry_number: index + 1,
      pokemon_species: { name, url: `https://pokeapi.co/api/v2/pokemon-species/${index + 1}/` },
    })),
    region: null,
    version_groups: [],
  };
  client.setQueryData(pokedexRetrieveOptions({ path: { id: "champions" } }).queryKey, detail);
}

function render(client: QueryClient, element: ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MantineProvider env="test">{element}</MantineProvider>
    </QueryClientProvider>,
  );
}

function optionValues(html: string) {
  return [...html.matchAll(/<div[^>]*data-combobox-option="true"[^>]*>/g)]
    .map(([tag]) => tag.match(/value="(?<value>[^"]+)"/)?.groups?.value)
    .filter((value): value is string => value !== undefined);
}

test("species select shows friendly copy on error", async () => {
  const client = createClient();
  const options = pokedexRetrieveOptions({ path: { id: "champions" } });
  await client
    .fetchQuery({
      queryKey: options.queryKey,
      queryFn: () => Promise.reject(new Error("offline")),
    })
    .catch(() => {});

  const html = render(client, <PokemonSelect />);
  assert.ok(html.includes(SELECT_ERROR_PLACEHOLDER.replaceAll("'", "&#x27;")));
  assert.ok(!html.includes("Error: Error: offline"));
  client.clear();
});

test("species select shows loading while pending", () => {
  const client = createClient();

  const html = render(client, <PokemonSelect />);
  assert.ok(html.includes("Loading..."));
  client.clear();
});

test("species select renders seeded species options", () => {
  const client = createClient();
  seedSpecies(client, ["pikachu", "venusaur"]);

  const html = render(client, <PokemonSelect dropdownOpened />);
  assert.deepEqual([...optionValues(html)].sort(), ["pikachu", "venusaur"]);
  assert.ok(html.includes(">Pikachu<"));
  assert.ok(html.includes(">Venusaur<"));
  assert.ok(!html.includes("pokeapi.co"));
  client.clear();
});
