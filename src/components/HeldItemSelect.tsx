import {
  itemAttributeRetrieveOptions,
  itemCategoryRetrieveOptions,
} from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { getRosterReference, isRosterId } from "#vgclaw/lib/teams/identifiers.ts";
import {
  getSelectRetryHandlers,
  SELECT_ERROR_PLACEHOLDER,
} from "#vgclaw/components/select-retry.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type HeldItemSelectProps = Omit<SelectProps, "data">;

type HeldItemOption = { value: string; label: string; disabled?: boolean };

function getSelectedItem(value: SelectProps["value"] | SelectProps["defaultValue"]) {
  if (typeof value !== "string") {
    return null;
  }
  const reference = getRosterReference("item", value);
  if (reference && reference.id === value) {
    return { value, label: reference.name };
  }
  if (isRosterId(value)) {
    return { value, label: `Unrecognized item (${value})`, disabled: true };
  }
  return null;
}

function withSelectedItem(options: HeldItemOption[], selected: HeldItemOption | null) {
  if (!selected || options.some(({ value }) => value === selected.value)) {
    return options;
  }
  return [...options, selected];
}

export default function HeldItemSelect(props: HeldItemSelectProps) {
  const heldItems = useQuery({
    ...itemAttributeRetrieveOptions({ path: { id: "holdable" } }),
    select: (data) => data.items,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  // Battle-activated items, including berries, have a separate holdable attribute.
  const activeHeldItems = useQuery({
    ...itemAttributeRetrieveOptions({ path: { id: "holdable-active" } }),
    select: (data) => data.items,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  // PokeAPI lists Mega Stones separately, without the holdable attribute.
  const megaStones = useQuery({
    ...itemCategoryRetrieveOptions({ path: { id: "mega-stones" } }),
    select: (data) => data.items,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const selectedValue = props.value === undefined ? props.defaultValue : props.value;
  const selected = getSelectedItem(selectedValue);

  if (heldItems.isError || activeHeldItems.isError || megaStones.isError) {
    return (
      <Select
        {...props}
        data={withSelectedItem([], selected)}
        placeholder={SELECT_ERROR_PLACEHOLDER}
        {...getSelectRetryHandlers(() => {
          heldItems.refetch();
          activeHeldItems.refetch();
          megaStones.refetch();
        })}
      />
    );
  }

  if (heldItems.isPending || activeHeldItems.isPending || megaStones.isPending) {
    return <Select {...props} data={withSelectedItem([], selected)} placeholder="Loading..." />;
  }

  const items = new Map<string, HeldItemOption>();
  for (const item of [...heldItems.data, ...activeHeldItems.data, ...megaStones.data]) {
    const reference = getRosterReference("item", item.name);
    if (!reference) {
      continue;
    }
    items.set(reference.id, { value: reference.id, label: reference.name });
  }
  const data = [...items.values()];

  return <Select {...props} data={withSelectedItem(data, selected)} />;
}
