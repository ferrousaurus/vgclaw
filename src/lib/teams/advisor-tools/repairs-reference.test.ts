import assert from "node:assert/strict";
import { test } from "node:test";
import { getTypeMatchups, lookupBattleData } from "#vgclaw/lib/teams/advisor-tools/lookup.ts";
import type { LookupBattleDataInput } from "#vgclaw/lib/teams/advisor-tools/lookup-types.ts";
import { parsePokeApiResourceUrl } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import { resolveNature, resolveSpecies } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { movesByKey, pokemonByKey } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  getTypeMultiplier,
  groupOffensive,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";
import {
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

const resolver = createFakeResolver();

const unknownRegulationLookups: LookupBattleDataInput[] = [
  { kind: "species", learnsMove: "Ice Beam", regulation: "M-A", limit: 5 },
  { kind: "move", types: ["Ice"], category: "Special", regulation: "M-A", limit: 2 },
  { kind: "species", learnsMove: "Ice Beam", regulation: "M-Z" },
];

const invalidLookupFilters: [LookupBattleDataInput, string][] = [
  [{ kind: "move", types: ["Faketype"] }, "unknown_reference"],
  [{ kind: "species", learnsMove: "Not A Move" }, "unknown_reference"],
  [{ kind: "species", ability: "Not An Ability" }, "unknown_reference"],
  [{ kind: "species", category: "Special" }, "invalid_input"],
  [{ kind: "ability", types: ["Ice"] }, "invalid_input"],
  [{ limit: 3 }, "invalid_input"],
];

test("normalization resolves local species/nature ids and flags absent/unknown/credentialed references", async () => {
  const venusaur = resolveSpecies("venusaur");
  assert.equal(venusaur.status, "ok");
  if (venusaur.status === "ok") {
    assert.equal(venusaur.assetKey, "Venusaur");
    assert.equal(venusaur.dexId, "venusaur");
  }
  const alolan = resolveSpecies("ninetalesalola");
  assert.equal(alolan.status, "ok");
  if (alolan.status === "ok") {
    assert.equal(alolan.assetKey, "Ninetales-Alola");
  }
  const indeedee = resolveSpecies("indeedeef");
  assert.equal(indeedee.status, "ok");
  if (indeedee.status === "ok") {
    assert.equal(indeedee.assetKey, "Indeedee-F");
  }
  const mega = resolveSpecies("Mega Venusaur");
  assert.equal(mega.status, "ok");
  if (mega.status === "ok") {
    assert.equal(mega.isMegaForm, true);
  }
  const absent = resolveSpecies("Mewtwo");
  assert.equal(absent.status, "not_in_reference_snapshot");
  assert.equal(resolveSpecies("Not A Pokemon").status, "unknown_reference");
  assert.equal(
    resolveSpecies("https://user:pass@pokeapi.co/api/v2/pokemon/25/").status,
    "unknown_reference",
  );
  assert.equal(resolveSpecies("https://pokeapi.co/api/v2/pokemon/25/").status, "unknown_reference");
  assert.equal(resolveNature("Timid").status, "ok");
  assert.equal(resolveNature("Not A Nature").status, "unknown_reference");

  const numericItem = await resolver.resolveItem("https://pokeapi.co/api/v2/item/211/");
  assert.equal(numericItem.status, "ok");
  if (numericItem.status === "ok") {
    assert.equal(numericItem.canonicalName, "Leftovers");
    assert.equal(numericItem.editorId, "leftovers");
    assert.equal(numericItem.editorUrl, "https://pokeapi.co/api/v2/item/211/");
  }
  const slugMove = await resolver.resolveMove("https://pokeapi.co/api/v2/move/close-combat/");
  assert.equal(slugMove.status, "ok");
  if (slugMove.status === "ok") {
    assert.equal(slugMove.canonicalName, "Close Combat");
    assert.equal(slugMove.editorId, "closecombat");
    assert.equal(slugMove.editorUrl, "https://pokeapi.co/api/v2/move/close-combat/");
  }
  const credential = await resolver.resolveItem("https://user:pass@pokeapi.co/api/v2/item/211/");
  assert.equal(credential.status, "unknown_reference");
  assert.equal(parsePokeApiResourceUrl("https://user:pass@pokeapi.co/api/v2/item/211/"), null);
});

test("type chart sparse neutral defaults, dual multipliers, and ability immunity separation work", async () => {
  assert.equal(getTypeMultiplier("Normal", "Electric"), 1);
  assert.equal(getTypeMultiplier("Normal", "Ghost"), 0);
  const fireFlying = getDefensiveMultipliers(["Fire", "Flying"]).byType;
  assert.equal(fireFlying.Rock, 4);
  assert.equal(fireFlying.Ground, 0);
  const matchups = await getTypeMatchups({ species: "Rotom", ability: "Levitate" }, resolver);
  assert.equal(matchups.status, "ok");
  const defensive = matchups.defensive as { byType: Record<string, number> };
  assert.equal(defensive.byType.Ground, 2);
  const immunities = matchups.abilityImmunities as {
    ability: string;
    immuneTypes: string[];
    caveats: string[];
  }[];
  assert.equal(immunities[0].ability, "Levitate");
  assert.deepEqual(immunities[0].immuneTypes, ["Ground"]);
  assert.ok(immunities[0].caveats.length > 0);
});

test("offensive multipliers do not clamp resisted or immune coverage to neutral", () => {
  const fire = getOffensiveMultipliers(["Fire"]);
  assert.equal(fire.coverageStatus, "computed");
  assert.equal(fire.byType.Water, 0.5);
  assert.equal(fire.byType.Grass, 2);
  const normal = getOffensiveMultipliers(["Normal"]);
  assert.equal(normal.byType.Ghost, 0);
  const combined = getOffensiveMultipliers(["Fire", "Water"]);
  assert.equal(combined.byType.Rock, 2);
  assert.equal(combined.byType.Water, 0.5);
  const normalFighting = getOffensiveMultipliers(["Normal", "Fighting"]);
  assert.equal(normalFighting.byType.Ghost, 0);
  const empty = getOffensiveMultipliers([]);
  assert.equal(empty.coverageStatus, "unknown_no_known_attack_types");
  assert.deepEqual(empty.byType, {});
  assert.deepEqual(groupOffensive(empty.byType), {
    superEffective: [],
    resisted: [],
    immune: [],
    neutral: [],
  });
  const unknown = getOffensiveMultipliers(["NotAType"]);
  assert.equal(unknown.coverageStatus, "unknown_no_known_attack_types");
  assert.deepEqual(unknown.unknownTypes, ["NotAType"]);
});

test("lookup_battle_data search mode filters Ice learners, special Ice moves, limits, and unknown filters", async () => {
  const iceLearners = await lookupBattleData(
    { kind: "species", learnsMove: "Ice Beam", limit: 5 },
    resolver,
  );
  assert.equal(iceLearners.status, "search_results");
  assert.ok(
    (iceLearners.results as unknown[]).length > 0 && (iceLearners.results as unknown[]).length <= 5,
  );
  for (const result of iceLearners.results as {
    kind: string;
    canonicalName: string;
    regulationCheck: { membershipInReferenceSnapshotTags: string };
  }[]) {
    assert.equal(result.kind, "species");
    assert.ok(pokemonByKey[result.canonicalName].moves.includes("Ice Beam"));
    assert.ok(!("moves" in result));
  }

  const specialIce = await lookupBattleData(
    { kind: "move", types: ["Ice"], category: "Special", limit: 5 },
    resolver,
  );
  assert.equal(specialIce.status, "search_results");
  assert.ok(
    (specialIce.results as unknown[]).length > 0 && (specialIce.results as unknown[]).length <= 5,
  );
  for (const result of specialIce.results as {
    kind: string;
    canonicalName: string;
    type: string;
    category: string;
  }[]) {
    assert.equal(result.type, "Ice");
    assert.equal(result.category, "Special");
    assert.ok(movesByKey[result.canonicalName]);
  }

  const limited = await lookupBattleData(
    { kind: "species", learnsMove: "Ice Beam", limit: 2 },
    resolver,
  );
  for (const [actual, expected] of [
    [limited.status, "search_results"],
    [limited.mode, "search"],
    [limited.limit, 2],
    [limited.resultCount, 2],
    [limited.truncated, true],
    [(limited.results as unknown[]).length <= 2, true],
    [(limited.totalMatched as number) > 2, true],
  ] as const) {
    assert.equal(actual, expected);
  }

  const filtersWithExactQuery = await lookupBattleData({ query: "a", limit: 2 }, resolver);
  assert.equal(filtersWithExactQuery.status, "invalid_input");
  assert.equal(filtersWithExactQuery.reason, "filters_with_exact_query");

  for (const input of unknownRegulationLookups) {
    const result = await lookupBattleData(input, resolver);
    assert.equal(result.status, "unknown_regulation");
    assert.deepEqual(result.results, []);
    assert.deepEqual(result.knownSnapshotRegulations, []);
  }

  for (const [input, status] of invalidLookupFilters) {
    const result = await lookupBattleData(input, resolver);
    assert.equal(result.status, status);
  }

  const exact = await lookupBattleData({ query: "Sitrus Berry", kind: "item" }, resolver);
  assert.equal(exact.status, "found");
  assert.deepEqual(
    [
      (exact as { data: { editorId?: string } }).data.editorId,
      (exact as { data: { editorUrl?: string } }).data.editorUrl,
    ],
    ["sitrusberry", "https://pokeapi.co/api/v2/item/sitrus-berry/"],
  );
  const exactRegulation = await lookupBattleData(
    { query: "Venusaur", kind: "species", regulation: "M-A" },
    resolver,
  );
  assert.equal(exactRegulation.status, "found");
  const { regulationCheck } = exactRegulation as {
    regulationCheck: {
      requestedTagKnownInSnapshot: boolean;
      membershipInReferenceSnapshotTags: string;
      currentRegulationValidity: string;
    };
  };
  assert.deepEqual(
    [
      regulationCheck.requestedTagKnownInSnapshot,
      regulationCheck.membershipInReferenceSnapshotTags,
      regulationCheck.currentRegulationValidity,
    ],
    [false, "unknown_tag", "unknown"],
  );
});

test("get_type_matchups team mode analyzes bound roster profiles and preserves unknown coverage", async () => {
  const roster = makeRoster([
    makeSlot("Venusaur", { moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"] }),
    {
      ...makeSlot("Whimsicott"),
      moves: [{ id: "https://evil.example/api/v2/move/182/" }, null, null, null],
    },
  ]);
  const team = await getTypeMatchups({}, resolver, roster);
  assert.equal(team.status, "ok");
  assert.equal(team.mode, "team_roster");
  const members = team.members as {
    slot: number;
    defensive: { byType: Record<string, number> } | null;
    abilityImmunities: unknown[];
    confirmedDamagingMoves: unknown[];
    moveCoverage: { coverageStatus: string };
  }[];
  assert.equal(members.length, 2);
  assert.equal(members[0].defensive?.byType.Fire, 2);
  assert.ok(members[0].confirmedDamagingMoves.length > 0);
  assert.equal(members[1].moveCoverage.coverageStatus, "unknown_no_resolved_damaging_moves");
  const unknownReferences = team.unknownReferences as { slot: number; field: string }[];
  assert.ok(unknownReferences.some((ref) => ref.slot === 2 && ref.field === "moves[1]"));

  const emptyTeam = await getTypeMatchups({}, resolver, makeRoster([]));
  assert.equal(emptyTeam.status, "ok");
  assert.equal(emptyTeam.mode, "team_roster");
  assert.equal((emptyTeam.members as unknown[]).length, 0);

  const specific = await getTypeMatchups({ species: "Venusaur" }, resolver, roster);
  assert.equal(specific.status, "ok");
  assert.equal(specific.mode, "specific");
  const noContext = await getTypeMatchups({}, resolver);
  assert.equal(noContext.status, "invalid_input");

  const unresolvedMoves = await getTypeMatchups(
    { types: ["Fire"], moves: ["Not A Move"] },
    resolver,
    roster,
  );
  assert.equal(unresolvedMoves.status, "ok");
  const coverage = unresolvedMoves.combinedMoveCoverage as {
    coverageStatus: string;
    byType: Record<string, number>;
  };
  assert.equal(coverage.coverageStatus, "unknown_no_known_attack_types");
  assert.deepEqual(coverage.byType, {});
  const unresolved = unresolvedMoves.unknownReferences as { reference: string }[];
  assert.ok(unresolved.some((ref) => ref.reference === "Not A Move"));
});
