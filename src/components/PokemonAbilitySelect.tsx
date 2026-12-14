import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type PokemonAbilitySelectProps = Omit<SelectProps, "data"> & {
  pokemon: string;
};

export default function PokemonAbilitySelect({ pokemon, ...props }: PokemonAbilitySelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...pokemonRetrieveOptions({ path: { id: pokemon } }),
    select: (d) =>
      d.abilities.map((a) => ({
        value: a.ability.url,
        label: a.ability.name,
      })) satisfies SelectProps["data"],
  });

  if (isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  if (isError) {
    return <Select {...props} data={[]} placeholder={`Error: ${error}`} />;
  }

  return <Select {...props} data={data} />;
}
