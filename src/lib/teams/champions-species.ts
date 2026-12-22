import type { PokedexDetail } from "#vgclaw/clients/pokeapi/types.gen.ts";
import { getSpecies, type SpeciesReference } from "#vgclaw/lib/teams/dex-reference.ts";
import { FormatsData } from "@pkmn/mods/champions";

export function getChampionsSpeciesOptions({ pokemon_entries }: PokedexDetail) {
  return pokemon_entries.flatMap(({ pokemon_species }) => {
    const species = getSpecies(pokemon_species.name);
    // PokeAPI lists base species only; Champions format data identifies playable forms.
    const regionalForms = (species.otherFormes ?? [])
      .map((name) => getSpecies(name))
      .filter((form) => isChampionsRegionalForm(form));

    return [species, ...regionalForms].map(({ name, id, baseSpecies }) => ({
      label: name,
      value: id,
      baseSpecies,
    }));
  });
}

export function getPokemonApiId(id: string) {
  const species = getSpecies(id);
  const name = species.name
    .toLowerCase()
    .replaceAll(/[^a-z0-9 -]/g, "")
    .replaceAll(" ", "-");
  // PokeAPI adds "breed" to each Paldean Tauros form name.
  return name.startsWith("tauros-paldea-") ? `${name}-breed` : name;
}

function isChampionsRegionalForm(species: SpeciesReference) {
  const format = FormatsData[species.id as Lowercase<string>];
  return (
    /^(?:Alola|Galar|Hisui|Paldea)(?:-|$)/.test(species.forme) &&
    !species.battleOnly &&
    Boolean(format) &&
    !format.isNonstandard
  );
}
