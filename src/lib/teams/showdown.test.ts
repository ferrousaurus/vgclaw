import assert from "node:assert/strict";
import { test } from "node:test";
import { Teams } from "@pkmn/sim";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { exportRoster, importRoster } from "#vgclaw/lib/teams/showdown.ts";

test("imports a Gen 9 paste with CRLF, header, and ignored common metadata", () => {
  const pasted = [
    "=== [gen9ou] Showdown Team ===",
    "",
    "Sparky (Pikachu) (M) @ Light Ball",
    "Ability: Static",
    "Level: 50",
    "Shiny: Yes",
    "Happiness: 255",
    "Tera Type: Electric",
    "EVs: 4 HP / 0 Atk / 0 Def / 252 SpA / 4 SpD / 0 Spe",
    "IVs: 0 Atk / 0 Spe",
    "Timid Nature",
    "Pokeball: Ultra Ball",
    "Gigantamax: No",
    "Dynamax Level: 10",
    "- Thunderbolt",
    "- Surf",
    "- Volt Switch",
    "- Hidden Power Ice",
  ].join("\r\n");

  const roster = importRoster(pasted);
  assert.deepEqual(roster, [
    {
      id: "pikachu",
      ability: { id: "static" },
      moves: [{ id: "thunderbolt" }, { id: "surf" }, { id: "voltswitch" }, { id: "hiddenpower" }],
      item: { id: "lightball" },
      nature: "timid",
      nickname: "Sparky",
      gender: "M",
      shiny: true,
      hp: 1,
      atk: 0,
      def: 0,
      spa: 32,
      spd: 1,
      spe: 0,
    },
    null,
    null,
    null,
    null,
    null,
  ]);
});

test("exports the current canonical roster after editing an imported set", () => {
  const roster = importRoster("Feraligatr\nAbility: Sheer Force");
  assert.ok(roster[0]);
  roster[0] = {
    ...roster[0],
    nickname: "Gator",
    ability: { id: "torrent" },
    item: { id: "leftovers" },
    nature: "adamant",
    gender: "M",
    shiny: true,
    moves: [{ id: "waterfall" }, { id: "crunch" }, null, null],
    hp: 1,
    atk: 32,
    spe: 32,
  };

  const text = exportRoster(roster);
  assert.match(text, /^Gator \(Feraligatr\) \(M\) @ Leftovers/m);
  assert.match(text, /^Ability: Torrent\s*$/m);
  assert.match(text, /^EVs: 4 HP \/ 252 Atk \/ 252 Spe\s*$/m);
  assert.deepEqual(importRoster(text), roster);
});

test("export rejects resource URLs instead of guessing provider number mappings", () => {
  const roster = importRoster("Feraligatr\nAbility: Sheer Force\n- Waterfall");
  assert.ok(roster[0]);
  for (const field of ["ability", "item", "move"] as const) {
    const invalid = structuredClone(roster);
    assert.ok(invalid[0]);
    const reference = { id: `https://pokeapi.co/api/v2/${field}/1/` };
    if (field === "move") {
      invalid[0].moves[0] = reference;
    } else {
      invalid[0][field] = reference;
    }
    assert.throws(() => exportRoster(invalid), /canonical named roster ID/);
  }
});

test("every native stat point survives export and reimport without double conversion", () => {
  const roster = importRoster("Mewtwo");
  assert.ok(roster[0]);
  for (const stat of ["hp", "atk", "def", "spa", "spd", "spe"] as const) {
    for (let points = 0; points <= 32; points++) {
      roster[0][stat] = points;
      assert.equal(importRoster(exportRoster(roster))[0]?.[stat], points, `${stat}: ${points}`);
    }
    roster[0][stat] = 0;
  }
});

test("export and import round-trip populated fields and every stat point", () => {
  const roster: Roster = [
    null,
    {
      id: "venusaur",
      ability: { id: "overgrow" },
      moves: [{ id: "gigadrain" }, { id: "sludgebomb" }, null, null],
      item: { id: "blacksludge" },
      nature: "bold",
      nickname: "",
      gender: null,
      shiny: false,
      hp: 32,
      atk: 0,
      def: 32,
      spa: 0,
      spd: 2,
      spe: 0,
    },
    null,
    null,
    null,
    null,
  ];

  const text = exportRoster(roster);
  assert.match(text, /EVs: 252 HP \/ 252 Def \/ 12 SpD/);
  assert.doesNotMatch(text, /Level:|IVs:|Tera Type:/);
  assert.deepEqual(importRoster(text), [
    {
      id: "venusaur",
      ability: { id: "overgrow" },
      moves: [{ id: "gigadrain" }, { id: "sludgebomb" }, null, null],
      item: { id: "blacksludge" },
      nature: "bold",
      nickname: "",
      gender: null,
      shiny: false,
      hp: 32,
      atk: 0,
      def: 32,
      spa: 0,
      spd: 2,
      spe: 0,
    },
    null,
    null,
    null,
    null,
    null,
  ]);
});

test("export and import round-trip optional fields, gender, shiny, and CRLF", () => {
  const roster: Roster = [
    {
      id: "charizardmegay",
      ability: { id: "drought" },
      moves: [{ id: "flamethrower" }, { id: "hurricane" }, { id: "solarbeam" }, { id: "roost" }],
      item: { id: "charizarditey" },
      nature: "modest",
      nickname: "Blaze",
      gender: "F",
      shiny: true,
      hp: 0,
      atk: 0,
      def: 1,
      spa: 32,
      spd: 1,
      spe: 32,
    },
    null,
    null,
    null,
    null,
    null,
  ];

  const text = exportRoster(roster);
  assert.match(text, /^Blaze \(Charizard-Mega-Y\) \(F\) @ Charizardite Y/);
  assert.match(text, /\nShiny: Yes/);
  assert.match(text, /\nEVs: 4 Def \/ 252 SpA \/ 4 SpD \/ 252 Spe/);
  assert.deepEqual(importRoster(text.replaceAll("\n", "\r\n")), roster);
});

test("Showdown parses exported text and its exported text imports into our model", () => {
  const roster: Roster = [
    {
      id: "pikachu",
      ability: { id: "static" },
      moves: [{ id: "thunderbolt" }, { id: "surf" }, null, null],
      item: { id: "lightball" },
      nature: "timid",
      nickname: "Sparky",
      gender: "M",
      shiny: true,
      hp: 1,
      atk: 0,
      def: 0,
      spa: 32,
      spd: 1,
      spe: 0,
    },
    null,
    null,
    null,
    null,
    null,
  ];

  const exported = exportRoster(roster);
  const parsedByShowdown = Teams.import(exported);
  assert.ok(parsedByShowdown);
  assert.equal(parsedByShowdown.length, 1);
  const [showdownSet] = parsedByShowdown;
  assert.ok(showdownSet);
  assert.equal(showdownSet.name, "Sparky");
  assert.equal(showdownSet.species, "Pikachu");
  assert.equal(showdownSet.gender, "M");
  assert.equal(showdownSet.item, "Light Ball");
  assert.equal(showdownSet.ability, "Static");
  assert.equal(showdownSet.nature, "Timid");
  assert.equal(showdownSet.shiny, true);
  assert.deepEqual(showdownSet.evs, { hp: 4, atk: 0, def: 0, spa: 252, spd: 4, spe: 0 });
  assert.deepEqual(showdownSet.moves, ["Thunderbolt", "Surf"]);

  const showdownText = Teams.export([
    {
      name: "Bulky",
      species: "Venusaur",
      item: "Black Sludge",
      ability: "Overgrow",
      moves: ["Giga Drain", "Sludge Bomb"],
      nature: "Bold",
      gender: "F",
      evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 12, spe: 0 },
      ivs: { hp: 31, atk: 0, def: 31, spa: 31, spd: 31, spe: 31 },
      level: 50,
      shiny: true,
    },
  ]);
  assert.deepEqual(importRoster(showdownText), [
    {
      id: "venusaur",
      ability: { id: "overgrow" },
      moves: [{ id: "gigadrain" }, { id: "sludgebomb" }, null, null],
      item: { id: "blacksludge" },
      nature: "bold",
      nickname: "Bulky",
      gender: "F",
      shiny: true,
      hp: 32,
      atk: 0,
      def: 32,
      spa: 0,
      spd: 2,
      spe: 0,
    },
    null,
    null,
    null,
    null,
    null,
  ]);
});

test("floors non-canonical EVs on import and exports the rounded value", () => {
  const roster = importRoster("Pikachu\nEVs: 248 HP");
  assert.deepEqual(roster, [
    {
      id: "pikachu",
      ability: null,
      moves: [null, null, null, null],
      item: null,
      nature: "hardy",
      nickname: "",
      gender: null,
      shiny: false,
      hp: 31,
      atk: 0,
      def: 0,
      spa: 0,
      spd: 0,
      spe: 0,
    },
    null,
    null,
    null,
    null,
    null,
  ]);

  const exported = exportRoster(roster);
  assert.match(exported, /EVs: 244 HP/);
});

test("imports minimal sets, defaults, and compacted slots", () => {
  const roster = importRoster("Pikachu\n\nCharizard (M) @ Leftovers\nShiny: no\n- Flamethrower");
  assert.equal(roster[0]?.id, "pikachu");
  assert.equal(roster[0]?.nature, "hardy");
  assert.equal(roster[0]?.gender, null);
  assert.equal(roster[0]?.shiny, false);
  assert.equal(roster[0]?.ability, null);
  assert.equal(roster[0]?.item, null);
  assert.deepEqual(roster[0]?.moves, [null, null, null, null]);
  assert.deepEqual(roster[0] && [roster[0].hp, roster[0].atk, roster[0].def], [0, 0, 0]);
  assert.equal(roster[1]?.id, "charizard");
  assert.equal(roster[1]?.gender, "M");
  assert.equal(roster[1]?.item?.id, "leftovers");
  assert.equal(roster[1]?.shiny, false);
  assert.deepEqual(roster[1]?.moves, [{ id: "flamethrower" }, null, null, null]);
  assert.deepEqual(roster.slice(2), [null, null, null, null]);
  assert.deepEqual(importRoster(""), [null, null, null, null, null, null]);
  assert.deepEqual(importRoster("=== [gen9] Empty ===\n"), [null, null, null, null, null, null]);
});

test("accepts Friendship metadata, zero EV lines, and preserves genderless N", () => {
  const roster = importRoster(
    [
      "Mewtwo",
      "Friendship: 0",
      "EVs: 0 HP / 0 Atk / 0 Def / 0 SpA / 0 SpD / 0 Spe",
      "- Psystrike",
    ].join("\n"),
  );
  assert.equal(roster[0]?.id, "mewtwo");
  assert.equal(roster[0]?.nickname, "");
  assert.equal(roster[0]?.gender, "N");
  assert.equal(roster[0]?.shiny, false);
  assert.equal(roster[0]?.nature, "hardy");
  assert.deepEqual(roster[0] && [roster[0].hp, roster[0].atk, roster[0].spe], [0, 0, 0]);
  assert.deepEqual(roster[0]?.moves, [{ id: "psystrike" }, null, null, null]);

  const mewtwoRoster = importRoster("Mewtwo\n- Psystrike");
  assert.equal(mewtwoRoster[0]?.gender, "N");
  assert.equal(importRoster(exportRoster(mewtwoRoster))[0]?.gender, "N");
});

test("rejects invalid species, items, abilities, moves, natures, and metadata", () => {
  assert.throws(() => importRoster("Notamon"), /unknown species "notamon"/);
  assert.throws(() => importRoster("Pikachu @ Fake Item"), /unknown item "Fake Item"/);
  assert.throws(
    () => importRoster("Pikachu\nAbility: Fake Ability"),
    /unknown ability "Fake Ability"/,
  );
  assert.throws(() => importRoster("Pikachu\n- Fake Move"), /unknown move "Fake Move"/);
  assert.throws(() => importRoster("Pikachu\nFake Nature"), /unknown nature "Fake"/);
  assert.throws(() => importRoster("Pikachu\nTera Type: Notatype"), /unknown Tera Type/);
  assert.throws(() => importRoster("Pikachu\nPokeball: Fake Ball"), /unknown Pokeball/);
  assert.throws(
    () => importRoster("Pikachu\nLevel: 101"),
    /Level must be an integer from 1 to 100/,
  );
  assert.throws(
    () => importRoster("Pikachu\nHappiness: 256"),
    /Happiness must be an integer from 0 to 255/,
  );
  assert.throws(
    () => importRoster("Pikachu\nDynamax Level: 11"),
    /Dynamax Level must be an integer from 0 to 10/,
  );
  assert.throws(
    () => importRoster("Pikachu\nIVs: 32 Atk"),
    /IVs for Atk must be an integer from 0 to 31/,
  );
});

test("rejects team size, move count, duplicates, and size limits", () => {
  const sevenSets = [
    "Pikachu",
    "Bulbasaur",
    "Charmander",
    "Squirtle",
    "Chikorita",
    "Cyndaquil",
    "Totodile",
  ].join("\n\n");
  assert.throws(() => importRoster(sevenSets), /Team has 7 sets; maximum is 6/);

  assert.throws(
    () =>
      importRoster("Pikachu\n- Thunderbolt\n- Surf\n- Volt Switch\n- Quick Attack\n- Iron Tail"),
    /has 5 moves; maximum is 4/,
  );
  assert.throws(
    () => importRoster("Charizard\n\nCharizard-Mega-Y"),
    /duplicate base species "Charizard"/,
  );
  assert.throws(
    () => importRoster("Pikachu\n- Thunderbolt\n- thunderbolt"),
    /duplicate move "Thunderbolt"/,
  );
  assert.throws(() => importRoster(`${"A".repeat(13)} (Pikachu)`), /nickname has 13 characters/);
  assert.throws(
    () => importRoster("Pikachu\nEVs: 253 HP"),
    /EVs for HP must be an integer from 0 to 252/,
  );
  assert.throws(
    () => importRoster("Pikachu\nEVs: 252 HP / 252 Atk / 252 Def"),
    /total 96 stat points; maximum is 66/,
  );
  assert.throws(
    () => importRoster("=== [gen9] One ===\n\nPikachu\n\n=== [gen9] Two ===\n\nBulbasaur"),
    /contains 2 teams; only one team is allowed/,
  );
});

test("rejects invalid rosters on export without partial text", () => {
  const invalidSpecies: Roster = [
    {
      id: "notamon",
      ability: null,
      moves: [null, null, null, null],
      item: null,
      nature: "hardy",
      nickname: "",
      gender: null,
      shiny: false,
      hp: 0,
      atk: 0,
      def: 0,
      spa: 0,
      spd: 0,
      spe: 0,
    },
    null,
    null,
    null,
    null,
    null,
  ];
  assert.throws(() => exportRoster(invalidSpecies), /unknown species "notamon"/);
  assert.throws(
    () =>
      exportRoster([
        { ...invalidSpecies[0]!, id: "pikachu" },
        { ...invalidSpecies[0]!, id: "pikachu" },
        null,
        null,
        null,
        null,
      ]),
    /duplicate base species "Pikachu"/,
  );
  assert.throws(
    () =>
      exportRoster([
        {
          ...invalidSpecies[0]!,
          id: "pikachu",
          moves: [{ id: "thunderbolt" }, { id: "thunderbolt" }, null, null],
        },
        null,
        null,
        null,
        null,
        null,
      ]),
    /duplicate move "Thunderbolt"/,
  );
});
