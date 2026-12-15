import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { getPokemonApiId } from "#vgclaw/lib/teams/champions-species.ts";
import { Select, type SelectProps } from "@mantine/core";
import { Dex } from "@pkmn/dex";
import { useQuery } from "@tanstack/react-query";
import { startCase } from "es-toolkit";

export type PokemonAbilitySelectProps = Omit<SelectProps, "data"> & {
  pokemon: string;
};

export default function PokemonAbilitySelect({ pokemon, ...props }: PokemonAbilitySelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...pokemonRetrieveOptions({ path: { id: getPokemonApiId(pokemon) } }),
    select: (d) =>
      d.abilities.map(({ ability }) => {
        const entry = Dex.abilities.get(ability.name);
        return { value: ability.url, label: entry.exists ? entry.name : startCase(ability.name) };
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
