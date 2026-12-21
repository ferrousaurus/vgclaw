import assert from "node:assert/strict";
import { test } from "node:test";
import {
  abilitiesByKey,
  checkRegulation,
  createResultMeta,
  itemsByKey,
  movesByKey,
  pokemonByKey,
  rulesetScope,
  snapshotRegulations,
  typeChart,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { getTypeMultiplier } from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

test("package-backed reference data supplies authoritative stats, learnsets, forms, items, and Moves", () => {
  assert.deepEqual(pokemonByKey.Heatran.types, ["Fire", "Steel"]);
  assert.deepEqual(pokemonByKey.Heatran.baseStats, {
    hp: 91,
    atk: 90,
    def: 106,
    spa: 130,
    spd: 106,
    spe: 77,
  });
  assert.equal(pokemonByKey.Heatran.pokedexNumber, 485);
  assert.ok(pokemonByKey.Heatran.moves.includes("Magma Storm"));
  assert.equal(movesByKey["Magma Storm"]?.type, "Fire");
  assert.equal(movesByKey["Magma Storm"]?.category, "Special");
  assert.equal(movesByKey["Magma Storm"]?.power, 100);

  assert.ok(pokemonByKey.Charizard.moves.includes("Slash"));
  assert.ok(!pokemonByKey["Tauros-Paldea-Combat"].moves.includes("Blizzard"));
  assert.ok(pokemonByKey["Indeedee-F"].moves.includes("Follow Me"));
  assert.equal(pokemonByKey["Indeedee-Female"], undefined);
  assert.deepEqual(pokemonByKey["Indeedee-F"].abilities, [
    "Own Tempo",
    "Synchronize",
    "Psychic Surge",
  ]);
  assert.deepEqual(pokemonByKey.Vivillon.abilities, [
    "Shield Dust",
    "Compound Eyes",
    "Friend Guard",
  ]);
  assert.equal(abilitiesByKey["Compound Eyes"]?.effect.length > 0, true);
  assert.equal(abilitiesByKey.Compoundeyes, undefined);
  assert.equal(pokemonByKey["Tauros-Paldea-Combat"].pokedexNumber, 128);
  assert.equal(pokemonByKey["Floette-Eternal"].types[0], "Fairy");
  assert.equal(pokemonByKey.Floette, undefined);
});

test("ability modifier heuristics stay field-specific and do not infer STAB or damage from doubled Speed", () => {
  for (const name of ["Chlorophyll", "Swift Swim"]) {
    const ability = abilitiesByKey[name];
    assert.ok(ability);
    assert.equal(ability.speedModifier, 2);
    assert.equal(ability.stabModifier, undefined);
    assert.equal(ability.damageModifier, undefined);
    assert.equal("stabModifier" in ability, false);
    assert.equal("damageModifier" in ability, false);
  }
  assert.equal(abilitiesByKey["Tough Claws"]?.damageModifier, 1.3);
  assert.equal(abilitiesByKey.Adaptability?.stabModifier, 2);
});

test("package-backed Mega forms and Mega Stones use package names, items, types, abilities, and stats", () => {
  const venusaurMega = pokemonByKey.Venusaur.mega?.find((mega) => mega.item === "Venusaurite");
  assert.ok(venusaurMega);
  assert.equal(venusaurMega.name, "Mega Venusaur");
  assert.equal(venusaurMega.ability, "Thick Fat");
  assert.deepEqual(venusaurMega.types, ["Grass", "Poison"]);
  assert.deepEqual(venusaurMega.baseStats, {
    hp: 80,
    atk: 100,
    def: 123,
    spa: 122,
    spd: 120,
    spe: 80,
  });
  const charizardMegas = pokemonByKey.Charizard.mega ?? [];
  assert.deepEqual(charizardMegas.map((mega) => mega.name).sort(), [
    "Mega Charizard X",
    "Mega Charizard Y",
  ]);
  assert.deepEqual(charizardMegas.find((mega) => mega.item === "Charizardite X")?.types, [
    "Fire",
    "Dragon",
  ]);
  assert.equal(charizardMegas.find((mega) => mega.item === "Charizardite Y")?.ability, "Drought");
  const absolMegaZ = pokemonByKey.Absol.mega?.find((mega) => mega.item === "Absolite Z");
  assert.ok(absolMegaZ);
  assert.equal(absolMegaZ.name, "Absol-Mega-Z");
  assert.equal(absolMegaZ.ability, "Sharpness");
  assert.deepEqual(absolMegaZ.types, ["Dark", "Ghost"]);
  assert.deepEqual(absolMegaZ.baseStats, {
    hp: 65,
    atk: 154,
    def: 60,
    spa: 75,
    spd: 60,
    spe: 151,
  });
  const feraligatrMega = pokemonByKey.Feraligatr.mega?.find((mega) => mega.item === "Feraligite");
  assert.ok(feraligatrMega);
  assert.equal(feraligatrMega.ability, "Dragonize");
  assert.equal(itemsByKey.Feraligite?.category, "Mega Stone");
  assert.equal(itemsByKey.Feraligatrite, undefined);
  assert.equal(itemsByKey["Absolite Z"]?.category, "Mega Stone");
  assert.equal("regulations" in venusaurMega, false);
});

test("Dex Champions type chart replaces old snapshot data and exposes all standard types", () => {
  assert.equal(Object.keys(typeChart).length, 18);
  assert.equal(getTypeMultiplier("Fairy", "Dragon"), 2);
  assert.equal(getTypeMultiplier("Ground", "Flying"), 0);
  assert.equal(getTypeMultiplier("Fire", "Fire"), 0.5);
  assert.equal(getTypeMultiplier("Dark", "Fairy"), 0.5);
  assert.equal(getTypeMultiplier("Normal", "Ghost"), 0);
});

test("package reference dataset carries no fabricated historical regulation or source commit metadata", () => {
  assert.deepEqual(snapshotRegulations, []);
  assert.deepEqual(rulesetScope.sourceRegulationsInSnapshot, []);
  assert.equal("regulations" in pokemonByKey.Venusaur, false);
  assert.equal("regulations" in itemsByKey["Sitrus Berry"], false);
  assert.equal("regulations" in (pokemonByKey.Charizard.mega?.[0] ?? {}), false);
  const meta = createResultMeta();
  assert.match(meta.source, /@pkmn\/dex/);
  assert.match(meta.source, /@pkmn\/mods\/champions/);
  assert.equal(meta.sourceCommit, "unavailable");
  assert.equal(meta.sourceCommitDate, "unavailable");
  assert.equal(meta.contentHash, "unavailable");
  assert.notEqual(meta.snapshotId, "champions-reference-270019fd082d");
  const requested = checkRegulation(undefined, "M-A");
  assert.equal(requested.requested, "Regulation M-A");
  assert.equal(requested.requestedTagKnownInSnapshot, false);
  assert.equal(requested.membershipInReferenceSnapshotTags, "unknown_tag");
  assert.equal(requested.currentRegulationValidity, "unknown");
  assert.deepEqual(requested.snapshotTags, []);
  assert.equal(checkRegulation(undefined, null).currentRegulationValidity, "unknown");
});
