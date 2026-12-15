import assert from "node:assert/strict";
import { test } from "node:test";
import {
  itemAttributeRetrieveOptions,
  itemCategoryRetrieveOptions,
} from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import HeldItemSelect from "#vgclaw/components/HeldItemSelect.tsx";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

const sitrusBerry = { name: "sitrus-berry", url: "https://pokeapi.co/api/v2/item/158/" };
const leftovers = { name: "leftovers", url: "https://pokeapi.co/api/v2/item/211/" };
const venusaurite = { name: "venusaurite", url: "https://pokeapi.co/api/v2/item/659/" };

test("held items include active berries, ordinary held items, and Mega Stones", () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(itemAttributeRetrieveOptions({ path: { id: "holdable" } }).queryKey, {
    id: 5,
    name: "holdable",
    descriptions: [],
    names: [],
    items: [leftovers],
  });
  client.setQueryData(itemAttributeRetrieveOptions({ path: { id: "holdable-active" } }).queryKey, {
    id: 4,
    name: "holdable-active",
    descriptions: [],
    names: [],
    items: [sitrusBerry, leftovers],
  });
  client.setQueryData(itemCategoryRetrieveOptions({ path: { id: "mega-stones" } }).queryKey, {
    id: 45,
    name: "mega-stones",
    names: [],
    pocket: { name: "battle", url: "https://pokeapi.co/api/v2/item-pocket/7/" },
    items: [venusaurite],
  });

  for (const [item, label] of [
    [sitrusBerry, "Sitrus Berry"],
    [leftovers, "Leftovers"],
    [venusaurite, "Venusaurite"],
  ] as const) {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MantineProvider>
          <HeldItemSelect value={item.url} searchable clearable />
        </MantineProvider>
      </QueryClientProvider>,
    );
    assert.ok(html.includes(`value="${label}"`), `${label} must be a selectable held item`);
    assert.ok(html.includes(`value="${item.url}"`), "Persist the existing PokeAPI URL value");
  }
  client.clear();
});
