import { pokedexRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { Select, type SelectProps } from "@mantine/core";
import { Dex } from "@pkmn/dex";
import { useQuery } from "@tanstack/react-query";

export type PokemonSelectProps = Omit<SelectProps, "data">;

export default function PokemonSelect(props: PokemonSelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...pokedexRetrieveOptions({ path: { id: "champions" } }),
    select: (d) =>
      d.pokemon_entries.map((p) => {
        const s = Dex.forGen(9).species.get(p.pokemon_species.name);
        return { label: s.name, value: s.id };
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
