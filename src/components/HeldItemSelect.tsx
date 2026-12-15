import {
  itemAttributeRetrieveOptions,
  itemCategoryRetrieveOptions,
} from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { Select, type SelectProps } from "@mantine/core";
import { Dex } from "@pkmn/dex";
import { useQuery } from "@tanstack/react-query";
import { startCase } from "es-toolkit";

export type HeldItemSelectProps = Omit<SelectProps, "data">;

export default function HeldItemSelect(props: HeldItemSelectProps) {
  const heldItems = useQuery({
    ...itemAttributeRetrieveOptions({ path: { id: "holdable" } }),
    select: (data) => data.items,
  });
  // Battle-activated items, including berries, have a separate holdable attribute.
  const activeHeldItems = useQuery({
    ...itemAttributeRetrieveOptions({ path: { id: "holdable-active" } }),
    select: (data) => data.items,
  });
  // PokeAPI lists Mega Stones separately, without the holdable attribute.
  const megaStones = useQuery({
    ...itemCategoryRetrieveOptions({ path: { id: "mega-stones" } }),
    select: (data) => data.items,
  });

  if (heldItems.isError || activeHeldItems.isError || megaStones.isError) {
    const error = heldItems.error ?? activeHeldItems.error ?? megaStones.error;
    return <Select {...props} data={[]} placeholder={`Error: ${error}`} />;
  }

  if (heldItems.isPending || activeHeldItems.isPending || megaStones.isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  const items = new Map(
    [...heldItems.data, ...activeHeldItems.data, ...megaStones.data].map((item) => [
      item.url,
      item,
    ]),
  );
  const data = [...items.values()].map((item) => {
    const entry = Dex.items.get(item.name);
    return { value: item.url, label: entry.exists ? entry.name : startCase(item.name) };
  });

  return <Select {...props} data={data} />;
}
