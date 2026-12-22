import assert from "node:assert/strict";
import { test } from "node:test";
import { itemsByKey, pokemonByKey, rulesetScope } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { analyzeTeamStructure } from "#vgclaw/lib/teams/advisor-tools/analysis.ts";
import {
  createAnalysisToolDefinition,
  createMetaSchema,
} from "#vgclaw/lib/teams/advisor-tools/advisor-tool-definitions.ts";
import { checkTeamLegality } from "#vgclaw/lib/teams/advisor-tools/legality.ts";
import {
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

const resolver = createFakeResolver();

function uniqueItemNames(count: number): string[] {
  return Object.entries(itemsByKey)
    .filter(([, item]) => item.category === "Hold Item")
    .map(([name]) => name)
    .slice(0, count);
}

test("check_team_legality handles empty, partial, and valid full rosters with snapshot scope", async () => {
  const empty = await checkTeamLegality(
    { roster: makeRoster([]), battleFormat: "doubles" },
    { resolver },
  );
  assert.equal(empty.teamStatus, "empty");
  assert.equal(empty.complete, false);
  assert.equal(empty.partial, true);
  assert.equal(empty.slots.length, 6);
  assert.equal(empty.meta.rulesetScope.statement, rulesetScope.statement);
  assert.equal(empty.currentRegulationValidity, "unknown");

  const partialValid = await checkTeamLegality(
    {
      roster: makeRoster([
        makeSlot("Venusaur"),
        makeSlot("Whimsicott", { moves: ["Tailwind", "Moonblast", "Protect", "Encore"] }),
      ]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.equal(partialValid.teamStatus, "partial_valid");
  assert.equal(partialValid.partial, true);
  assert.equal(partialValid.summary.errors, 0);
  assert.equal(partialValid.summary.unknowns, 0);

  const partialSet = await checkTeamLegality(
    {
      roster: makeRoster([
        makeSlot("Venusaur", { ability: null, item: null, moves: ["Protect", null, null, null] }),
      ]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.equal(partialSet.teamStatus, "partial_valid");
  assert.ok(partialSet.summary.incompletes > 0);
  assert.ok(partialSet.issues.some((issue) => issue.code === "ability_missing"));
  assert.ok(partialSet.issues.some((issue) => issue.code === "moves_incomplete"));
  assert.equal(partialSet.summary.errors, 0);

  const speciesNames = [
    "Venusaur",
    "Whimsicott",
    "Incineroar",
    "Garchomp",
    "Charizard",
    "Clefable",
  ];
  const items = uniqueItemNames(6);
  const full = await checkTeamLegality(
    {
      roster: makeRoster(
        speciesNames.map((species, index) => makeSlot(species, { item: items[index] })),
      ),
      battleFormat: "singles",
    },
    { resolver },
  );
  assert.equal(full.complete, true);
  assert.equal(full.partial, false);
  assert.equal(full.teamStatus, "valid");
  assert.equal(full.summary.errors, 0);
});

test("check_team_legality flags duplicates, ability/learnset mismatches, Mega compatibility, and point limits", async () => {
  const duplicateSpecies = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Venusaur"), makeSlot("Venusaur")]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.equal(duplicateSpecies.teamStatus, "invalid");
  assert.ok(duplicateSpecies.issues.some((issue) => issue.code === "duplicate_base_species"));
  assert.ok(
    duplicateSpecies.issues.some(
      (issue) => issue.code === "duplicate_base_species" && issue.severity === "error",
    ),
  );

  const duplicateItem = await checkTeamLegality(
    {
      roster: makeRoster([
        makeSlot("Venusaur", { item: "Sitrus Berry" }),
        makeSlot("Whimsicott", { item: "Sitrus Berry" }),
      ]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(duplicateItem.issues.some((issue) => issue.code === "duplicate_held_item"));

  const moveMismatch = await checkTeamLegality(
    {
      roster: makeRoster([
        makeSlot("Venusaur", { moves: ["Protect", "Protect", "Fake Out", "Giga Drain"] }),
      ]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(moveMismatch.issues.some((issue) => issue.code === "duplicate_move_in_slot"));
  assert.ok(moveMismatch.issues.some((issue) => issue.code === "move_not_in_learnset"));

  const abilityMismatch = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Venusaur", { ability: "Intimidate" })]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(abilityMismatch.issues.some((issue) => issue.code === "ability_not_in_species_list"));
  assert.equal(abilityMismatch.teamStatus, "invalid");

  const megaOk = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Venusaur", { item: "Venusaurite" })]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.equal(megaOk.summary.errors, 0);
  const megaSlot = megaOk.slots[0] as {
    megaForm: { name: string; ability: string } | null;
    item: { category: string | null } | null;
  };
  assert.equal(megaSlot.megaForm?.name, "Mega Venusaur");
  assert.equal(megaSlot.item?.category, "Mega Stone");

  const megaMismatch = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Charizard", { item: "Venusaurite" })]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(megaMismatch.issues.some((issue) => issue.code === "mega_stone_incompatible"));
  assert.equal(megaMismatch.teamStatus, "invalid");

  const overBudget = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Venusaur", { points: { hp: 32, atk: 32, def: 3 } })]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(overBudget.issues.some((issue) => issue.code === "stat_points_over_budget"));
  assert.equal(overBudget.teamStatus, "invalid");

  const exactBudget = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Venusaur", { points: { hp: 32, atk: 32, def: 2 } })]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.equal(exactBudget.summary.errors, 0);

  const statOutOfRange = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Venusaur", { points: { hp: 33 } })]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(statOutOfRange.issues.some((issue) => issue.code === "stat_points_out_of_range"));
  assert.equal(statOutOfRange.teamStatus, "invalid");
});

test("check_team_legality reports unknown references explicitly instead of omitting slots", async () => {
  const absentSpecies = await checkTeamLegality(
    {
      roster: makeRoster([{ ...makeSlot("Venusaur"), id: "mewtwo" }]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(
    absentSpecies.issues.some((issue) => issue.code === "species_not_in_reference_snapshot"),
  );
  assert.equal(absentSpecies.teamStatus, "unknown");

  const badMove = await checkTeamLegality(
    {
      roster: makeRoster([
        {
          ...makeSlot("Venusaur"),
          moves: [{ id: "https://evil.example/api/v2/move/182/" }, null, null, null],
        },
      ]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  assert.ok(badMove.issues.some((issue) => issue.code === "move_unknown_reference"));
  assert.equal(badMove.teamStatus, "unknown");
  assert.equal(badMove.slots[0].moves[0].status, "unknown_reference");

  const unknownTag = await checkTeamLegality(
    {
      roster: makeRoster([makeSlot("Venusaur")]),
      battleFormat: "doubles",
    },
    { resolver, regulation: "Regulation M-Z" },
  );
  assert.equal(unknownTag.regulationCheck.membershipInReferenceSnapshotTags, "unknown_tag");
  assert.equal(unknownTag.currentRegulationValidity, "unknown");
  assert.equal(unknownTag.teamStatus, "partial_valid");
});

test("analyze_team_structure uses actual moves and gates doubles bring-four vs singles analysis", async () => {
  const whimsicottEntry = pokemonByKey.Whimsicott;
  const tailwindMoves = [
    "Tailwind",
    ...whimsicottEntry.moves.filter((move) => move !== "Tailwind").slice(0, 3),
  ];
  const threeMembers = makeRoster([
    makeSlot("Venusaur"),
    makeSlot("Whimsicott", { moves: tailwindMoves }),
    makeSlot("Incineroar", {
      ability: "Intimidate",
      moves: ["Fake Out", "Protect", "Flare Blitz", "Will-O-Wisp"],
    }),
  ]);
  const beforeJson = JSON.stringify(threeMembers);

  const doublesThree = await analyzeTeamStructure(
    { roster: threeMembers, battleFormat: "doubles" },
    { resolver },
  );
  assert.equal(JSON.stringify(threeMembers), beforeJson);
  const bringFourThree = (
    doublesThree.formatAnalysis as { bringFour: { status: string; required: number } }
  ).bringFour;
  assert.equal(bringFourThree.status, "insufficient_members");
  assert.equal(bringFourThree.required, 4);

  const roleSummary = doublesThree.roleSummary as {
    slot: number;
    roles: { role: string; evidence: string[] }[];
  }[];
  assert.ok(
    roleSummary[1].roles.some(
      (role) => role.role === "speed_control" && role.evidence.includes("Tailwind"),
    ),
  );
  assert.ok(roleSummary[2].roles.some((role) => role.role === "fake_out"));
  assert.ok(roleSummary[2].roles.some((role) => role.role === "intimidate"));
  const members = doublesThree.members as {
    slot: number;
    speed: { computedSpeed: number; baseSpeed: number; spePoints: number } | null;
  }[];
  assert.equal(members[0].speed?.computedSpeed, 100);
  const venusaurSpeed = members[0].speed;
  assert.ok(venusaurSpeed);
  assert.equal(venusaurSpeed.baseSpeed, pokemonByKey.Venusaur.baseStats.spe);
  const natureModifier = 1;
  assert.equal(
    venusaurSpeed.computedSpeed,
    Math.floor((venusaurSpeed.baseSpeed + 20 + venusaurSpeed.spePoints) * natureModifier),
  );

  const fourMembers = makeRoster([
    makeSlot("Venusaur"),
    makeSlot("Whimsicott", { moves: tailwindMoves }),
    makeSlot("Incineroar", {
      ability: "Intimidate",
      moves: ["Fake Out", "Protect", "Flare Blitz", "Will-O-Wisp"],
    }),
    makeSlot("Garchomp"),
  ]);
  const doublesFour = await analyzeTeamStructure(
    { roster: fourMembers, battleFormat: "doubles" },
    { resolver },
  );
  const { bringFour } = doublesFour.formatAnalysis as {
    bringFour: {
      status: string;
      topModes: { slots: number[]; score: number; caveats: string[] }[];
    };
  };
  assert.equal(bringFour.status, "available");
  assert.ok(bringFour.topModes.length > 0 && bringFour.topModes.length <= 3);
  assert.equal(bringFour.topModes[0].slots.length, 4);
  assert.ok(bringFour.topModes[0].caveats.some((caveat) => /no battle simulation/i.test(caveat)));
  assert.ok((doublesFour.pairEvidence as unknown[]).length > 0);
  assert.ok((doublesFour.winConditions as unknown[]).length > 0);
  assert.ok((doublesFour.archetypeHypotheses as unknown[]).length > 0);

  const singles = await analyzeTeamStructure(
    { roster: fourMembers, battleFormat: "singles" },
    { resolver },
  );
  const singlesFormat = singles.formatAnalysis as {
    bringFour: { status: string };
    singlesAnalysis: {
      hazards: { present: unknown[]; gapNote: string };
      pivots: { present: unknown[]; gapNote: string };
      statusPressure: { present: unknown[]; gapNote: string };
    };
  };
  assert.equal(singlesFormat.bringFour.status, "not_applicable");
  assert.ok(Array.isArray(singlesFormat.singlesAnalysis.hazards.present));
  assert.ok(Array.isArray(singlesFormat.singlesAnalysis.pivots.present));
  assert.ok(Array.isArray(singlesFormat.singlesAnalysis.statusPressure.present));
  assert.ok(!("topModes" in (singlesFormat.bringFour as Record<string, unknown>)));

  const unresolved = await analyzeTeamStructure(
    {
      roster: makeRoster([
        {
          ...makeSlot("Venusaur"),
          moves: [
            { id: "https://evil.example/api/v2/move/182/" },
            makeSlot("Venusaur").moves[1],
            makeSlot("Venusaur").moves[2],
            makeSlot("Venusaur").moves[3],
          ],
        },
      ]),
      battleFormat: "doubles",
    },
    { resolver },
  );
  const unknownReferences = unresolved.unknownReferences as { slot: number; field: string }[];
  assert.ok(
    unknownReferences.some((reference) => reference.slot === 1 && reference.field === "moves[1]"),
  );
});

test("analyze_team_structure takes no arguments and strips extra keys a model sends", () => {
  const { definition } = createAnalysisToolDefinition(createMetaSchema());
  assert.deepEqual(definition.inputSchema.parse({}), {});
  // Free-tier models have been observed calling this tool with invented keys
  // (battleFormat, roster, slot) instead of an empty argument object. The
  // schema strips unknown keys so the call still returns the server-bound
  // analysis instead of looping on validation errors until the chat's
  // iteration cap ends the run with no advice text.
  assert.deepEqual(
    definition.inputSchema.parse({ battleFormat: "doubles", roster: "[]", slot: "1" }),
    {},
  );
});
