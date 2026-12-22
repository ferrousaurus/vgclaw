import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Dex } from "@pkmn/dex";

const outputPath = fileURLToPath(new URL("../src/lib/teams/data/dex-gen9.json", import.meta.url));

const dex = Dex.forGen(9);

const data = {
  species: dex.species.all().map((species) => ({
    id: species.id,
    name: species.name,
    baseSpecies: species.baseSpecies,
    baseStats: species.baseStats,
    gender: species.gender ?? null,
    forme: species.forme,
    battleOnly: species.battleOnly ?? null,
    otherFormes: species.otherFormes ?? null,
  })),
  natures: dex.natures.all().map((nature) => ({
    id: nature.id,
    name: nature.name,
    plus: nature.plus ?? null,
    minus: nature.minus ?? null,
  })),
  abilities: dex.abilities.all().map(({ id, name }) => ({ id, name })),
  items: dex.items.all().map(({ id, name }) => ({ id, name })),
  moves: dex.moves.all().map(({ id, name }) => ({ id, name })),
  types: dex.types.all().map(({ id, name }) => ({ id, name })),
  aliases: dex.data.Aliases,
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Wrote ${outputPath}`);
