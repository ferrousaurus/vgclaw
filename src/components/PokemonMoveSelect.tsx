import { pokemonRetrieveOptions } from "#vgclaw/clients/pokeapi/@tanstack/react-query.gen.ts";
import { Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

export type PokemonMoveSelectProps = Omit<SelectProps, "data"> & {
  pokemon: string;
};

export default function PokemonMoveSelect({ pokemon, ...props }: PokemonMoveSelectProps) {
  const { isPending, isError, error, data } = useQuery({
    ...pokemonRetrieveOptions({ path: { id: pokemon } }),
    select: (d) =>
      d.moves.map((m) => ({ value: m.move.url, label: m.move.name })) satisfies SelectProps["data"],
  });

  if (isPending) {
    return <Select {...props} data={[]} placeholder="Loading..." />;
  }

  if (isError) {
    return <Select {...props} data={[]} placeholder={`Error: ${error}`} />;
  }

  return <Select {...props} data={data} />;
}
