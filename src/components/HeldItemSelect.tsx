import { itemAttributeRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type HeldItemSelectProps = Omit<SelectProps, "data">;

export default function HeldItemSelect(props: HeldItemSelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...itemAttributeRetrieveOptions({ path: { id: "holdable" } }),
    select: (d) =>
      d.items.map((item) => ({ value: item.url, label: item.name })) satisfies SelectProps["data"],
  });

  if (isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  if (isError) {
    return <Select {...props} data={[]} placeholder={`Error: ${error}`} />;
  }

  return <Select {...props} data={data} />;
}
