import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { getPokemonApiId } from "#vgclaw/lib/teams/champions-species.ts";
import { Select, type SelectProps } from "@mantine/core";
import { Dex } from "@pkmn/dex";
import { useQuery } from "@tanstack/react-query";
import { startCase } from "es-toolkit";

export type PokemonMoveSelectProps = Omit<SelectProps, "data"> & {
  pokemon: string;
  excludedMoveIds?: readonly string[];
};

export default function PokemonMoveSelect({
  pokemon,
  excludedMoveIds = [],
  ...props
}: PokemonMoveSelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...pokemonRetrieveOptions({ path: { id: getPokemonApiId(pokemon) } }),
    select: (d) =>
      d.moves.map(({ move }) => {
        const entry = Dex.moves.get(move.name);
        return { value: move.url, label: entry.exists ? entry.name : startCase(move.name) };
      }),
  });

  if (isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  if (isError) {
    return <Select {...props} data={[]} placeholder={`Error: ${error}`} />;
  }

  return <Select {...props} data={data.filter(({ value }) => !excludedMoveIds.includes(value))} />;
}
