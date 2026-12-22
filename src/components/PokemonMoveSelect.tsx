import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { getPokemonApiId } from "#vgclaw/lib/teams/champions-species.ts";
import { getRosterReference, isRosterId } from "#vgclaw/lib/teams/identifiers.ts";
import {
  getSelectRetryHandlers,
  SELECT_ERROR_PLACEHOLDER,
} from "#vgclaw/components/select-retry.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type PokemonMoveSelectProps = Omit<SelectProps, "data"> & {
  pokemon: string;
  excludedMoveIds?: readonly string[];
};

type MoveOption = { value: string; label: string; disabled?: boolean };

function getSelectedMove(value: SelectProps["value"] | SelectProps["defaultValue"]) {
  if (typeof value !== "string") {
    return null;
  }
  const reference = getRosterReference("move", value);
  if (reference && reference.id === value) {
    return { value, label: reference.name };
  }
  if (isRosterId(value)) {
    return { value, label: `Unrecognized move (${value})`, disabled: true };
  }
  return null;
}

function withSelectedMove(options: MoveOption[], selected: MoveOption | null) {
  if (!selected || options.some(({ value }) => value === selected.value)) {
    return options;
  }
  return [...options, selected];
}

export default function PokemonMoveSelect({
  pokemon,
  excludedMoveIds = [],
  ...props
}: PokemonMoveSelectProps) {
  const { isPending, isError, refetch, data } = useQuery({
    ...pokemonRetrieveOptions({ path: { id: getPokemonApiId(pokemon) } }),
    select: (d) => {
      const options = new Map<string, MoveOption>();
      for (const { move } of d.moves) {
        const reference = getRosterReference("move", move.name);
        if (!reference) {
          continue;
        }
        options.set(reference.id, { value: reference.id, label: reference.name });
      }
      return [...options.values()];
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const selectedValue = props.value === undefined ? props.defaultValue : props.value;
  const selected = getSelectedMove(selectedValue);

  if (isPending) {
    return <Select {...props} data={withSelectedMove([], selected)} placeholder="Loading..." />;
  }

  if (isError) {
    return (
      <Select
        {...props}
        data={withSelectedMove([], selected)}
        placeholder={SELECT_ERROR_PLACEHOLDER}
        {...getSelectRetryHandlers(refetch)}
      />
    );
  }

  const excludedMoveIdSet = new Set(excludedMoveIds);
  const available = data.filter(({ value }) => !excludedMoveIdSet.has(value));
  return <Select {...props} data={withSelectedMove(available, selected)} />;
}
