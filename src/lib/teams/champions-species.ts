import type { PokedexDetail } from "#vgclaw/clients/pokeapi/types.gen.ts";
import { Dex, type Species } from "@pkmn/dex";
import { FormatsData } from "@pkmn/mods/champions";

export function getChampionsSpeciesOptions({ pokemon_entries }: PokedexDetail) {
  return pokemon_entries.flatMap(({ pokemon_species }) => {
    const species = dex.species.get(pokemon_species.name);
    // PokeAPI lists base species only; Champions format data identifies playable forms.
    const regionalForms = (species.otherFormes ?? [])
      .map((name) => dex.species.get(name))
      .filter(isChampionsRegionalForm);

    return [species, ...regionalForms].map(({ name, id, baseSpecies }) => ({
      label: name,
      value: id,
      baseSpecies,
    }));
  });
}

export function getPokemonApiId(id: string) {
  const species = dex.species.get(id);
  if (!isChampionsRegionalForm(species)) return id;

  const name = species.name
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replaceAll(" ", "-");
  // PokeAPI adds "breed" to each Paldean Tauros form name.
  return name.startsWith("tauros-paldea-") ? `${name}-breed` : name;
}

const dex = Dex.forGen(9);

function isChampionsRegionalForm(species: Species) {
  const format = FormatsData[species.id as Lowercase<string>];
  return (
    /^(Alola|Galar|Hisui|Paldea)(-|$)/.test(species.forme) &&
    !species.battleOnly &&
    !!format &&
    !format.isNonstandard
  );
}
