import { pokedexRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { getChampionsSpeciesOptions } from "#vgclaw/lib/teams/champions-species.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type PokemonSelectProps = Omit<SelectProps, "data"> & {
  excludedSpecies?: readonly string[];
};

export default function PokemonSelect({ excludedSpecies = [], ...props }: PokemonSelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...pokedexRetrieveOptions({ path: { id: "champions" } }),
    select: getChampionsSpeciesOptions,
  });

  if (isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  if (isError) {
    return <Select {...props} data={[]} placeholder={`Error: ${error}`} />;
  }

  return (
    <Select
      {...props}
      data={data.filter(({ baseSpecies }) => !excludedSpecies.includes(baseSpecies))}
    />
  );
}
