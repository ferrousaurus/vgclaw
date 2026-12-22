import { pokedexRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { getChampionsSpeciesOptions } from "#vgclaw/lib/teams/champions-species.ts";
import {
  getSelectRetryHandlers,
  SELECT_ERROR_PLACEHOLDER,
} from "#vgclaw/components/select-retry.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type PokemonSelectProps = Omit<SelectProps, "data"> & {
  excludedSpecies?: readonly string[];
};

export default function PokemonSelect({ excludedSpecies = [], ...props }: PokemonSelectProps) {
  const { isPending, isError, refetch, data } = useQuery({
    ...pokedexRetrieveOptions({ path: { id: "champions" } }),
    select: getChampionsSpeciesOptions,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  if (isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  if (isError) {
    return (
      <Select
        {...props}
        data={[]}
        placeholder={SELECT_ERROR_PLACEHOLDER}
        {...getSelectRetryHandlers(refetch)}
      />
    );
  }

  const excludedSpeciesSet = new Set(excludedSpecies);
  return (
    <Select
      {...props}
      data={data.filter(({ baseSpecies }) => !excludedSpeciesSet.has(baseSpecies))}
    />
  );
}
