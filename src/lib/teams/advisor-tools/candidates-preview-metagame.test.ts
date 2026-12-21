import assert from "node:assert/strict";
import { test } from "node:test";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import { findSlotCandidates } from "#vgclaw/lib/teams/advisor-tools/candidates.ts";
import {
  getMetagameSnapshot,
  parsePikalyticsChampionsHtml,
  pikalyticsChampionsUrl,
} from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import { previewTeamChange } from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
  sampleHtmlPage,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

const resolver = createFakeResolver();

function doublesContext(roster = makeRoster([canonicalSlot(makeSlot("Venusaur"))])) {
  return { roster, battleFormat: "doubles" as const };
}

test("find_slot_candidates returns a bounded legal snapshot shortlist with transparent scoring", async () => {
  const result = await findSlotCandidates(
    doublesContext(),
    { slot: 2, role: "Tailwind", types: ["Fairy"] },
    { resolver },
  );
  assert.equal(result.status, "ok");
  const candidates = result.candidates as {
    species: string;
    types: string[];
    roleReview: { matched: boolean; recognized: boolean };
    typeMatch: { matchedTypes: string[] };
    scoring: { total: number; breakdown: Record<string, number> };
    tradeoffs: string[];
  }[];
  assert.ok(candidates.length > 0 && candidates.length <= 3);
  assert.ok(candidates.some((candidate) => candidate.species === "Whimsicott"));
  for (const candidate of candidates) {
    assert.ok(candidate.types.includes("Fairy"));
    assert.equal(candidate.roleReview.matched, true);
    assert.deepEqual(candidate.typeMatch.matchedTypes, ["Fairy"]);
    const { breakdown } = candidate.scoring;
    assert.equal(
      candidate.scoring.total,
      breakdown.roleBonus +
        breakdown.typeBonus +
        breakdown.defensiveGapBonus +
        breakdown.offensiveGapBonus,
    );
    assert.ok(
      candidate.tradeoffs.some((tradeoff) => /no moves, ability, item, or SP/i.test(tradeoff)),
    );
  }
  assert.equal((result.shortlistCount as number) <= 3, true);
  assert.ok(!("moves" in candidates[0]));
});

test("find_slot_candidates excludes duplicate base species and reports unknown regulation tags conservatively", async () => {
  const grass = await findSlotCandidates(
    doublesContext(),
    { slot: 2, types: ["Grass"] },
    { resolver },
  );
  assert.equal(grass.status, "ok");
  const grassCandidates = grass.candidates as { species: string }[];
  assert.ok(grassCandidates.length > 0);
  assert.ok(grassCandidates.every((candidate) => candidate.species !== "Venusaur"));
  assert.ok((grass.excludedCounts as { duplicateBaseSpecies: number }).duplicateBaseSpecies >= 1);

  const filtered = await findSlotCandidates(
    doublesContext(),
    { slot: 2, role: "Tailwind", regulation: "M-A" },
    { resolver },
  );
  assert.equal(filtered.status, "unknown_regulation");
  assert.deepEqual(filtered.candidates, []);
  assert.deepEqual(filtered.knownSnapshotRegulations, []);

  const unknownRegulation = await findSlotCandidates(
    doublesContext(),
    { slot: 2, role: "Tailwind", regulation: "Regulation M-Z" },
    { resolver },
  );
  assert.equal(unknownRegulation.status, "unknown_regulation");
  assert.deepEqual(unknownRegulation.candidates, []);
});

test("find_slot_candidates scores requested gap types and reports gap coverage evidence", async () => {
  const context = doublesContext(makeRoster([makeSlot("Raichu")]));
  const result = await findSlotCandidates(
    context,
    { slot: 2, gap: "Ground weakness" },
    { resolver },
  );
  assert.equal(result.status, "ok");
  const gaps = result.currentGaps as {
    gapTypesUsedForDefense: string[];
    gapTypesUsedForOffense: string[];
  };
  assert.ok(gaps.gapTypesUsedForDefense.includes("Ground"));
  assert.ok(gaps.gapTypesUsedForOffense.includes("Ground"));
  const candidates = result.candidates as {
    gapCoverage: { defensiveEvidence: string[] };
    scoring: { breakdown: { defensiveGapBonus: number } };
  }[];
  assert.ok(candidates.length > 0 && candidates.length <= 3);
  assert.ok(candidates[0].gapCoverage.defensiveEvidence.some((line) => line.includes("Ground")));
  assert.ok(candidates[0].scoring.breakdown.defensiveGapBonus > 0);

  const occupied = await findSlotCandidates(
    context,
    { slot: 1, gap: "Ground weakness" },
    { resolver },
  );
  assert.equal(occupied.replaces, "Raichu");

  const invalidRole = await findSlotCandidates(
    context,
    { slot: 2, role: "Not A Real Role" },
    { resolver },
  );
  assert.equal(invalidRole.status, "invalid_input");

  const badType = await findSlotCandidates(context, { slot: 2, types: ["Faketype"] }, { resolver });
  assert.equal(badType.status, "unknown_reference");

  const noCriteria = await findSlotCandidates(context, { slot: 2 }, { resolver });
  assert.equal(noCriteria.status, "invalid_input");
});

test("preview_team_change resolves editor identifiers, keeps immutable snapshots, and never persists", async () => {
  const context = doublesContext();
  const originalJson = JSON.stringify(context.roster);

  const preview = await previewTeamChange(
    context,
    {
      slot: 2,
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
  assert.equal(preview.status, "preview");
  assert.equal(preview.readOnly, true);
  assert.equal(preview.persisted, false);
  const slotAfter = preview.slotAfter as {
    id: string;
    ability: { id: string };
    item: { id: string };
    moves: ({ id: string } | null)[];
    nature: string;
    hp: number;
    spe: number;
    def: number;
  };
  assert.equal(slotAfter.id, "whimsicott");
  assert.equal(slotAfter.ability.id, "prankster");
  assert.equal(slotAfter.item.id, "focussash");
  assert.equal(slotAfter.moves[0]?.id, "tailwind");
  assert.equal(slotAfter.moves.length, 4);
  assert.equal(slotAfter.nature, "timid");
  const diff = preview.diff as { field: string; before: unknown; after: unknown }[];
  assert.ok(diff.some((change) => change.field === "species" && change.before === null));
  assert.ok(diff.some((change) => change.field === "moves[1]"));
  assert.ok(diff.some((change) => change.field === "points.hp" && change.after === 32));
  const legality = preview.legality as { teamStatus: string; summary: { errors: number } };
  assert.equal(legality.teamStatus, "partial_valid");
  assert.equal(legality.summary.errors, 0);
  const coverage = preview.coverageImpact as {
    defensiveWeaknessDelta: unknown[];
    offensiveCoverageDelta: { addedSuperEffectiveTypes: string[] };
    note: string;
  };
  assert.ok(Array.isArray(coverage.defensiveWeaknessDelta));
  assert.ok(Array.isArray(coverage.offensiveCoverageDelta.addedSuperEffectiveTypes));
  assert.ok(/not a battle simulation/i.test(coverage.note));

  assert.equal(JSON.stringify(context.roster), originalJson);
  const returnedAfter = preview.after as RosterLike;
  returnedAfter[1]!.nature = "bold";
  returnedAfter[1]!.moves[0]!.id = "mutated";
  const returnedBefore = preview.before as RosterLike;
  returnedBefore[0]!.nature = "bold";
  assert.equal(JSON.stringify(context.roster), originalJson);
  assert.equal((preview.slotAfter as { nature: string }).nature, "timid");
  assert.equal(preview.slotBefore, null);

  const updateExisting = await previewTeamChange(
    context,
    {
      slot: 1,
      patch: { nature: "bold", points: { def: 10 }, move: { index: 4, id: null } },
    },
    { resolver },
  );
  assert.equal(updateExisting.status, "preview");
  const updatedSlot = updateExisting.slotAfter as {
    nature: string;
    def: number;
    moves: unknown[];
  };
  assert.equal(updatedSlot.nature, "bold");
  assert.equal(updatedSlot.def, 10);
  assert.equal(updatedSlot.moves.length, 4);
  assert.equal(updatedSlot.moves[3], null);
  const updateDiff = updateExisting.diff as { field: string }[];
  assert.ok(updateDiff.some((change) => change.field === "moves[4]"));
  assert.equal(JSON.stringify(context.roster), originalJson);
});

type RosterLike = ({
  nature: string;
  moves: ({ id: string } | null)[];
} | null)[];

test("preview_team_change rejects invalid budgets, unknown input, and reports proposed legality issues", async () => {
  const context = doublesContext();

  const overBudget = await previewTeamChange(
    context,
    {
      slot: 2,
      patch: { species: "Whimsicott", points: { hp: 32, atk: 32, def: 3 } },
    },
    { resolver },
  );
  assert.equal(overBudget.status, "rejected");
  assert.equal(overBudget.reason, "invalid_point_budget");

  const perStat = await previewTeamChange(
    context,
    { slot: 2, patch: { species: "Whimsicott", points: { hp: 33 } } },
    { resolver },
  );
  assert.equal(perStat.status, "rejected");
  assert.equal(perStat.reason, "invalid_point_budget");

  const negative = await previewTeamChange(
    context,
    { slot: 2, patch: { species: "Whimsicott", points: { hp: -1 } } },
    { resolver },
  );
  assert.equal(negative.status, "rejected");
  assert.equal(negative.reason, "invalid_point_budget");

  const unknownPointKey = await previewTeamChange(
    context,
    {
      slot: 2,
      patch: { species: "Whimsicott", points: { speed: 4 } },
    },
    { resolver },
  );
  assert.equal(unknownPointKey.status, "rejected");
  assert.equal(unknownPointKey.reason, "invalid_input");

  const extraPatchKey = await previewTeamChange(
    context,
    { slot: 2, patch: { species: "Whimsicott", level: 50 } },
    { resolver },
  );
  assert.equal(extraPatchKey.status, "rejected");
  assert.equal(extraPatchKey.reason, "invalid_input");

  const extraRootKey = await previewTeamChange(
    context,
    { slot: 2, patch: { species: "Whimsicott" }, roster: [] },
    { resolver },
  );
  assert.equal(extraRootKey.status, "rejected");
  assert.equal(extraRootKey.reason, "invalid_input");

  const emptyPatch = await previewTeamChange(context, { slot: 2, patch: {} }, { resolver });
  assert.equal(emptyPatch.status, "rejected");
  assert.equal(emptyPatch.reason, "invalid_input");

  const badSlot = await previewTeamChange(
    context,
    { slot: 7, patch: { species: "Whimsicott" } },
    { resolver },
  );
  assert.equal(badSlot.status, "rejected");
  assert.equal(badSlot.reason, "invalid_input");

  const emptySlotNoSpecies = await previewTeamChange(
    context,
    { slot: 2, patch: { points: { hp: 1 } } },
    { resolver },
  );
  assert.equal(emptySlotNoSpecies.status, "rejected");
  assert.equal(emptySlotNoSpecies.reason, "slot_empty_requires_species");

  const absentSpecies = await previewTeamChange(
    context,
    { slot: 2, patch: { species: "Mewtwo" } },
    { resolver },
  );
  assert.equal(absentSpecies.status, "rejected");
  assert.equal(absentSpecies.reason, "not_in_reference_snapshot");

  const megaSpecies = await previewTeamChange(
    context,
    { slot: 2, patch: { species: "Mega Venusaur" } },
    { resolver },
  );
  assert.equal(megaSpecies.status, "rejected");
  assert.equal(megaSpecies.reason, "invalid_input");

  const unknownMove = await previewTeamChange(
    context,
    { slot: 1, patch: { move: { index: 1, id: "Not A Move" } } },
    { resolver },
  );
  assert.equal(unknownMove.status, "rejected");
  assert.equal(unknownMove.reason, "unknown_reference");

  const offOriginMove = await previewTeamChange(
    context,
    {
      slot: 1,
      patch: { move: { index: 1, id: "https://evil.example/api/v2/move/182/" } },
    },
    { resolver },
  );
  assert.equal(offOriginMove.status, "rejected");
  assert.equal(offOriginMove.reason, "unknown_reference");

  const unknownNature = await previewTeamChange(
    context,
    { slot: 1, patch: { nature: "Boldish" } },
    { resolver },
  );
  assert.equal(unknownNature.status, "rejected");
  assert.equal(unknownNature.reason, "unknown_reference");

  const illegalMove = await previewTeamChange(
    context,
    { slot: 1, patch: { move: { index: 1, id: "Fake Out" } } },
    { resolver },
  );
  assert.equal(illegalMove.status, "preview");
  const illegalLegality = illegalMove.legality as {
    teamStatus: string;
    issues: { code: string }[];
  };
  assert.equal(illegalLegality.teamStatus, "invalid");
  assert.ok(illegalLegality.issues.some((issue) => issue.code === "move_not_in_learnset"));

  const duplicateSpecies = await previewTeamChange(
    context,
    { slot: 2, patch: { species: "Venusaur" } },
    { resolver },
  );
  assert.equal(duplicateSpecies.status, "preview");
  const dupLegality = duplicateSpecies.legality as {
    issues: { code: string }[];
  };
  assert.ok(dupLegality.issues.some((issue) => issue.code === "duplicate_base_species"));
});

test("Pikalytics HTML parser reads only evidence-supported rows and rejects unsupported layouts", () => {
  const parsed = parsePikalyticsChampionsHtml(sampleHtmlPage(), 2);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.format, "gen9championsvgc2026regmd");
    assert.equal(parsed.regulationLabel, "Reg M-D");
    assert.equal(parsed.updatedLabel, "Dec 14, 2026");
    assert.equal(parsed.gamesCount, 45_254);
    assert.equal(parsed.entries.length, 2);
    assert.deepEqual(parsed.entries[0], {
      rank: 1,
      speciesName: "Rillaboom",
      usagePercent: 53,
      winPercent: 50,
      broughtPercent: 65.1,
      leadsPercent: 39.9,
      tier: "S",
      types: ["grass"],
    });
    assert.equal(parsed.entries[1].speciesName, "Sneasler");
  }

  const noFormat = parsePikalyticsChampionsHtml("<html><body>No cards</body></html>", 5);
  assert.equal(noFormat.ok, false);
  const singlesFormat = parsePikalyticsChampionsHtml(
    '<div class="home-landing" data-format="gen9championsbssregma"></div>',
    5,
  );
  assert.equal(singlesFormat.ok, false);
  const noCards = parsePikalyticsChampionsHtml(
    '<div class="home-landing" data-format="gen9championsvgc2026regmd"></div>',
    5,
  );
  assert.equal(noCards.ok, false);
});

test("get_metagame_snapshot uses bounded allowlisted fetch and returns structured unavailable cases", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const ok = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    { limit: 2 },
    {
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(url);
        capturedInit = init;
        return new Response(sampleHtmlPage(), {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }) as typeof fetch,
      now: () => new Date("2026-12-15T00:00:00.000Z"),
    },
  );
  assert.equal(ok.status, "ok");
  assert.equal(capturedUrl, pikalyticsChampionsUrl);
  assert.equal(capturedInit?.redirect, "error");
  assert.equal(ok.sourceFormat, "gen9championsvgc2026regmd");
  assert.equal(ok.regulationLabel, "Reg M-D");
  assert.equal(ok.retrievedAt, "2026-12-15T00:00:00.000Z");
  assert.equal((ok.entries as unknown[]).length, 2);
  assert.equal(ok.entryCount, 2);

  let singlesFetched = false;
  const singles = await getMetagameSnapshot(
    { battleFormat: "singles" },
    {},
    {
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
      fetchImpl: (async () => {
        singlesFetched = true;
        return new Response(sampleHtmlPage(), { status: 200 });
      }) as typeof fetch,
    },
  );
  assert.equal(singles.status, "unavailable");
  assert.equal(singles.reason, "singles_usage_not_configured");
  assert.equal(singlesFetched, false);
  assert.deepEqual(singles.entries, []);

  const networkFailure = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch; throw must reject
      fetchImpl: (async () => {
        throw new TypeError("network down");
      }) as typeof fetch,
    },
  );
  assert.equal(networkFailure.status, "unavailable");
  assert.equal(networkFailure.reason, "fetch_failed");
  assert.deepEqual(networkFailure.entries, []);

  const timeout = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch; throw must reject
      fetchImpl: (async () => {
        const error = new Error("timed out");
        error.name = "TimeoutError";
        throw error;
      }) as typeof fetch,
    },
  );
  assert.equal(timeout.status, "unavailable");
  assert.equal(timeout.reason, "timeout");

  const httpError = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      fetchImpl: (() => Promise.resolve(new Response("nope", { status: 503 }))) as typeof fetch,
    },
  );
  assert.equal(httpError.status, "unavailable");
  assert.equal(httpError.reason, "http_status_503");

  const redirectResponse = new Response(sampleHtmlPage(), {
    status: 200,
    headers: { "content-type": "text/html" },
  });
  Object.defineProperty(redirectResponse, "redirected", { value: true });
  const redirected = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      fetchImpl: (() => Promise.resolve(redirectResponse)) as typeof fetch,
    },
  );
  assert.equal(redirected.status, "unavailable");
  assert.equal(redirected.reason, "redirect_blocked");

  const wrongType = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      fetchImpl: (() =>
        Promise.resolve(
          new Response("{}", {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        )) as typeof fetch,
    },
  );
  assert.equal(wrongType.status, "unavailable");
  assert.equal(wrongType.reason, "unexpected_content_type");

  const tooLarge = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      fetchImpl: (() =>
        Promise.resolve(
          new Response("<html></html>", {
            status: 200,
            headers: {
              "content-type": "text/html",
              "content-length": "3000000",
            },
          }),
        )) as typeof fetch,
    },
  );
  assert.equal(tooLarge.status, "unavailable");
  assert.equal(tooLarge.reason, "response_too_large");

  const unparsed = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      fetchImpl: (() =>
        Promise.resolve(
          new Response("<html><body>changed layout</body></html>", {
            status: 200,
            headers: { "content-type": "text/html" },
          }),
        )) as typeof fetch,
    },
  );
  assert.equal(unparsed.status, "unavailable");
  assert.equal(unparsed.reason, "parser_unrecognized");
  assert.deepEqual(unparsed.entries, []);
});

test("createAdvisorServerTools exports the eight server tools bound to the roster snapshot", async () => {
  const roster = makeRoster([canonicalSlot(makeSlot("Venusaur")), null, null, null, null, null]);
  let fetched = false;
  const tools = createAdvisorServerTools(
    { roster, battleFormat: "singles" },
    {
      resolver,
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
      metagameFetch: (async () => {
        fetched = true;
        return new Response(sampleHtmlPage(), { status: 200 });
      }) as typeof fetch,
    },
  );
  assert.deepEqual(
    tools.map((tool) => tool.name),
    [
      "lookup_battle_data",
      "check_team_legality",
      "get_type_matchups",
      "get_metagame_snapshot",
      "analyze_team_structure",
      "find_slot_candidates",
      "preview_team_change",
      "suggest",
    ],
  );

  const runTool = async (index: number, input: unknown): Promise<Record<string, unknown>> => {
    const { execute } = tools[index];
    assert.ok(execute !== undefined, `tool ${index} must expose execute`);
    return (await execute(input as never)) as Record<string, unknown>;
  };

  const metagameResult = await runTool(3, { limit: 2 });
  assert.equal(metagameResult.status, "unavailable");
  assert.equal(metagameResult.reason, "singles_usage_not_configured");
  assert.equal(fetched, false);

  const originalJson = JSON.stringify(roster);
  const legalityResult = await runTool(1, {});
  assert.equal(legalityResult.teamStatus, "partial_valid");
  assert.deepEqual(legalityResult.populatedSlots, [1]);

  const previewResult = await runTool(6, {
    slot: 2,
    patch: { species: "Whimsicott" },
  });
  assert.equal(previewResult.status, "preview");
  assert.equal(previewResult.readOnly, true);
  assert.equal(previewResult.persisted, false);
  assert.equal(JSON.stringify(roster), originalJson);

  const afterPreviewLegality = await runTool(1, {});
  assert.deepEqual(afterPreviewLegality.populatedSlots, [1]);
});
