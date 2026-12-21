import assert from "node:assert/strict";
import { test } from "node:test";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import { findSlotCandidates } from "#vgclaw/lib/teams/advisor-tools/candidates.ts";
import { parsePikalyticsChampionsHtml } from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import {
  canonicalSlot,
  makeRoster,
  makeSlot,
  sampleHtmlPage,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";
import {
  doublesContext,
  resolver,
} from "#vgclaw/lib/teams/advisor-tools/candidates-preview-metagame-helpers.ts";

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
