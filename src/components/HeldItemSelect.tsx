import { itemAttributeRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { Select, type SelectProps } from "@mantine/core";
import { Dex } from "@pkmn/dex";
import { useQuery } from "@tanstack/react-query";
import { startCase } from "es-toolkit";

export type HeldItemSelectProps = Omit<SelectProps, "data">;

export default function HeldItemSelect(props: HeldItemSelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...itemAttributeRetrieveOptions({ path: { id: "holdable" } }),
    select: (d) =>
      d.items.map((item) => {
        const entry = Dex.items.get(item.name);
        return { value: item.url, label: entry.exists ? entry.name : startCase(item.name) };
      }),
  });

  if (isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  if (isError) {
    return <Select {...props} data={[]} placeholder={`Error: ${error}`} />;
  }

  return <Select {...props} data={data} />;
}
