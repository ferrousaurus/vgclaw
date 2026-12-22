import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { getPokemonApiId } from "#vgclaw/lib/teams/champions-species.ts";
import { getRosterReference, isRosterId } from "#vgclaw/lib/teams/identifiers.ts";
import {
  getSelectRetryHandlers,
  SELECT_ERROR_PLACEHOLDER,
} from "#vgclaw/components/select-retry.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type PokemonAbilitySelectProps = Omit<SelectProps, "data"> & {
  pokemon: string;
};

type AbilityOption = { value: string; label: string; disabled?: boolean };

function getSelectedAbility(value: SelectProps["value"] | SelectProps["defaultValue"]) {
  if (typeof value !== "string") {
    return null;
  }
  const reference = getRosterReference("ability", value);
  if (reference && reference.id === value) {
    return { value, label: reference.name };
  }
  if (isRosterId(value)) {
    return { value, label: `Unrecognized ability (${value})`, disabled: true };
  }
  return null;
}

function withSelectedAbility(options: AbilityOption[], selected: AbilityOption | null) {
  if (!selected || options.some(({ value }) => value === selected.value)) {
    return options;
  }
  return [...options, selected];
}

export default function PokemonAbilitySelect({ pokemon, ...props }: PokemonAbilitySelectProps) {
  const { isPending, isError, refetch, data } = useQuery({
    ...pokemonRetrieveOptions({ path: { id: getPokemonApiId(pokemon) } }),
    select: (d) => {
      const options = new Map<string, AbilityOption>();
      for (const { ability } of d.abilities) {
        const reference = getRosterReference("ability", ability.name);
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
  const selected = getSelectedAbility(selectedValue);

  if (isPending) {
    return <Select {...props} data={withSelectedAbility([], selected)} placeholder="Loading..." />;
  }

  if (isError) {
    return (
      <Select
        {...props}
        data={withSelectedAbility([], selected)}
        placeholder={SELECT_ERROR_PLACEHOLDER}
        {...getSelectRetryHandlers(refetch)}
      />
    );
  }

  return <Select {...props} data={withSelectedAbility(data, selected)} />;
}
