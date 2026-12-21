import assert from "node:assert/strict";
import { test } from "node:test";
import type { RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import { previewTeamChange } from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import { dex } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

const resolver = createFakeResolver();

function makeReplacementPreviewContext() {
  const populated = {
    ...canonicalSlot(
      makeSlot("Venusaur", {
        moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"],
        nature: "timid",
        points: { hp: 32, atk: 32, def: 2 },
      }),
    ),
    nickname: "V-Max",
    gender: "N" as const,
    shiny: true,
  };
  const context = { roster: makeRoster([populated]), battleFormat: "doubles" as const };
  return { populated, context, originalJson: JSON.stringify(context.roster) };
}

test("preview species replacement resets the slot then applies explicit patch fields and diff", async () => {
  const { populated, context, originalJson } = makeReplacementPreviewContext();

  const replaceOnly = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Whimsicott" } },
    { resolver },
  );
  assert.equal(replaceOnly.status, "preview");
  assert.equal(replaceOnly.slotReset, true);
  const slotAfter = replaceOnly.slotAfter as NonNullable<RosterSlot>;
  for (const [label, actual, expected] of [
    ["id", slotAfter.id, "whimsicott"],
    ["ability", slotAfter.ability, null],
    ["item", slotAfter.item, null],
    ["nature", slotAfter.nature, "hardy"],
    ["nickname", slotAfter.nickname, ""],
    ["gender", slotAfter.gender, dex.species.get("whimsicott").gender ?? null],
    ["shiny", slotAfter.shiny, false],
    ["hp", slotAfter.hp, 0],
    ["atk", slotAfter.atk, 0],
    ["def", slotAfter.def, 0],
  ] as const) {
    assert.equal(actual, expected, label);
  }
  assert.deepEqual(slotAfter.moves, [null, null, null, null]);
  const clearDiff = replaceOnly.diff as { field: string; after: unknown }[];
  for (const field of [
    "ability",
    "item",
    "moves[1]",
    "moves[2]",
    "moves[3]",
    "moves[4]",
    "nature",
    "nickname",
    "shiny",
    "points.hp",
    "points.atk",
    "points.def",
  ]) {
    assert.ok(
      clearDiff.some((change) => change.field === field),
      `replacement diff should include ${field}`,
    );
  }
  assert.equal(JSON.stringify(context.roster), originalJson);

  const explicitAfterReset = await previewTeamChange(
    context,
    {
      slot: 1,
      patch: {
        species: "Whimsicott",
        ability: "Prankster",
        item: "Focus Sash",
        move: { index: 1, id: "Tailwind" },
        nature: "Timid",
        points: { hp: 32, spe: 32, def: 2 },
      },
    },
    { resolver },
  );
  assert.equal(explicitAfterReset.status, "preview");
  assert.equal(explicitAfterReset.slotReset, true);
  const patchedSlot = explicitAfterReset.slotAfter as NonNullable<RosterSlot>;
  for (const [label, actual, expected] of [
    ["id", patchedSlot.id, "whimsicott"],
    ["ability", patchedSlot.ability?.id, "prankster"],
    ["item", patchedSlot.item?.id, "focussash"],
    ["moves[1]", patchedSlot.moves[0]?.id, "tailwind"],
    ["moves[2]", patchedSlot.moves[1], null],
    ["nature", patchedSlot.nature, "timid"],
    ["hp", patchedSlot.hp, 32],
    ["spe", patchedSlot.spe, 32],
    ["def", patchedSlot.def, 2],
  ] as const) {
    assert.equal(actual, expected, label);
  }
  const explicitDiff = explicitAfterReset.diff as { field: string; after: unknown }[];
  assert.ok(explicitDiff.some((change) => change.field === "moves[2]" && change.after === null));
  assert.ok(
    explicitDiff.some((change) => change.field === "ability" && change.after === "prankster"),
  );
  const explicitLegality = explicitAfterReset.legality as {
    teamStatus: string;
    summary: { errors: number };
  };
  assert.equal(explicitLegality.summary.errors, 0);
  assert.equal(explicitLegality.teamStatus, "partial_valid");

  const sameSpecies = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Venusaur", nature: "bold" } },
    { resolver },
  );
  assert.equal(sameSpecies.status, "preview");
  assert.equal(sameSpecies.slotReset, false);
  const sameSlot = sameSpecies.slotAfter as NonNullable<RosterSlot>;
  for (const [label, actual, expected] of [
    ["ability", sameSlot.ability?.id, populated.ability?.id],
    ["item", sameSlot.item?.id, populated.item?.id],
    ["nature", sameSlot.nature, "bold"],
    ["hp", sameSlot.hp, 32],
    ["atk", sameSlot.atk, 32],
    ["def", sameSlot.def, 2],
  ] as const) {
    assert.equal(actual, expected, label);
  }
  assert.deepEqual(sameSlot.moves, populated.moves);
  assert.deepEqual(
    (sameSpecies.diff as { field: string }[]).map((change) => change.field),
    ["nature"],
  );
  assert.equal(JSON.stringify(context.roster), originalJson);

  const resetClearsOldBudget = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Whimsicott" } },
    { resolver },
  );
  assert.equal(resetClearsOldBudget.status, "preview");
  const overResetBudget = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Whimsicott", points: { hp: 32, atk: 32, def: 3 } } },
    { resolver },
  );
  assert.equal(overResetBudget.status, "rejected");
  assert.equal(overResetBudget.reason, "invalid_point_budget");
});

test("advisor tool registry attaches distinct teamSnapshotId, uses injected pokeApiResolver, and supports team matchup defaults", async () => {
  const roster = makeRoster([canonicalSlot(makeSlot("Venusaur"))]);
  const toolsA = createAdvisorServerTools({ roster, battleFormat: "singles" }, { resolver });
  const toolsSame = createAdvisorServerTools(
    { roster: structuredClone(roster), battleFormat: "singles" },
    { resolver },
  );
  const modifiedRoster = makeRoster([canonicalSlot(makeSlot("Venusaur", { points: { hp: 1 } }))]);
  const toolsChanged = createAdvisorServerTools(
    { roster: modifiedRoster, battleFormat: "singles" },
    { resolver },
  );
  const toolsFormatChanged = createAdvisorServerTools(
    { roster, battleFormat: "doubles" },
    { resolver },
  );

  const runTool = async (
    tools: ReturnType<typeof createAdvisorServerTools>,
    index: number,
    input: unknown,
  ): Promise<Record<string, unknown>> => {
    const { execute } = tools[index];
    assert.ok(execute !== undefined);
    return (await execute(input as never)) as Record<string, unknown>;
  };
  const metaOf = (result: Record<string, unknown>) =>
    result.meta as { teamSnapshotId: string; snapshotId: string };

  const lookupResult = await runTool(toolsA, 0, { query: "Venusaur", kind: "species" });
  const legalityResult = await runTool(toolsA, 1, {});
  const typeTeamResult = await runTool(toolsA, 2, {});
  const metagameResult = await runTool(toolsA, 3, { limit: 2 });
  const analysisResult = await runTool(toolsA, 4, {});
  const candidatesResult = await runTool(toolsA, 5, { slot: 2, types: ["Grass"] });
  const previewResult = await runTool(toolsA, 6, { slot: 2, patch: { species: "Whimsicott" } });
  const results = [
    lookupResult,
    legalityResult,
    typeTeamResult,
    metagameResult,
    analysisResult,
    candidatesResult,
    previewResult,
  ];
  const teamIds = results.map((result) => metaOf(result).teamSnapshotId);
  const datasetIds = results.map((result) => metaOf(result).snapshotId);
  assert.ok(teamIds.every((id) => id.startsWith("team-")));
  assert.equal(new Set(teamIds).size, 1);
  assert.equal(new Set(datasetIds).size, 1);
  assert.notEqual(teamIds[0], datasetIds[0]);
  assert.equal(typeTeamResult.mode, "team_roster");
  assert.equal(metagameResult.status, "unavailable");

  const sameId = metaOf(await runTool(toolsSame, 1, {})).teamSnapshotId;
  const changedId = metaOf(await runTool(toolsChanged, 1, {})).teamSnapshotId;
  const formatChangedId = metaOf(await runTool(toolsFormatChanged, 3, { limit: 1 })).teamSnapshotId;
  assert.equal(sameId, teamIds[0]);
  assert.notEqual(changedId, teamIds[0]);
  assert.notEqual(formatChangedId, teamIds[0]);
  assert.equal(metaOf(await runTool(toolsChanged, 1, {})).snapshotId, datasetIds[0]);

  let injectedCalled = false;
  const injectedTools = createAdvisorServerTools(
    { roster, battleFormat: "singles" },
    {
      // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
      pokeApiResolver: async (request) => {
        injectedCalled = true;
        if (request.kind === "ability") {
          return {
            status: "ok",
            kind: "ability",
            name: "prankster",
            id: 158,
            canonicalUrl: "https://pokeapi.co/api/v2/ability/158/",
          };
        }
        return { status: "not_found" };
      },
    },
  );
  const preview = await runTool(injectedTools, 6, { slot: 1, patch: { ability: "Prankster" } });
  assert.equal(preview.status, "preview");
  const slotAfter = preview.slotAfter as { ability: { id: string } | null };
  assert.equal(slotAfter.ability?.id, "prankster");
  assert.equal(injectedCalled, true);
});
