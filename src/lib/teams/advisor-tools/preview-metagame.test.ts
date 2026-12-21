import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getMetagameSnapshot,
  pikalyticsChampionsUrl,
} from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import { previewTeamChange } from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import { sampleHtmlPage } from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";
import {
  doublesContext,
  resolver,
} from "#vgclaw/lib/teams/advisor-tools/candidates-preview-metagame-helpers.ts";

type RosterLike = ({
  nature: string;
  moves: ({ id: string } | null)[];
} | null)[];

const rejectedPreviewCases: [unknown, string][] = [
  [
    { slot: 2, patch: { species: "Whimsicott", points: { hp: 32, atk: 32, def: 3 } } },
    "invalid_point_budget",
  ],
  [{ slot: 2, patch: { species: "Whimsicott", points: { hp: 33 } } }, "invalid_point_budget"],
  [{ slot: 2, patch: { species: "Whimsicott", points: { hp: -1 } } }, "invalid_point_budget"],
  [{ slot: 2, patch: { species: "Whimsicott", points: { speed: 4 } } }, "invalid_input"],
  [{ slot: 2, patch: { species: "Whimsicott", level: 50 } }, "invalid_input"],
  [{ slot: 2, patch: { species: "Whimsicott" }, roster: [] }, "invalid_input"],
  [{ slot: 2, patch: {} }, "invalid_input"],
  [{ slot: 7, patch: { species: "Whimsicott" } }, "invalid_input"],
  [{ slot: 2, patch: { points: { hp: 1 } } }, "slot_empty_requires_species"],
  [{ slot: 2, patch: { species: "Mewtwo" } }, "not_in_reference_snapshot"],
  [{ slot: 2, patch: { species: "Mega Venusaur" } }, "invalid_input"],
  [{ slot: 1, patch: { move: { index: 1, id: "Not A Move" } } }, "unknown_reference"],
  [
    {
      slot: 1,
      patch: { move: { index: 1, id: "https://evil.example/api/v2/move/182/" } },
    },
    "unknown_reference",
  ],
  [{ slot: 1, patch: { nature: "Boldish" } }, "unknown_reference"],
];

function redirectedResponse(): Response {
  const response = new Response(sampleHtmlPage(), {
    status: 200,
    headers: { "content-type": "text/html" },
  });
  Object.defineProperty(response, "redirected", { value: true });
  return response;
}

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
  for (const [label, actual, expected] of [
    ["id", slotAfter.id, "whimsicott"],
    ["ability", slotAfter.ability.id, "prankster"],
    ["item", slotAfter.item.id, "focussash"],
    ["moves[1]", slotAfter.moves[0]?.id, "tailwind"],
    ["moves.length", slotAfter.moves.length, 4],
    ["nature", slotAfter.nature, "timid"],
  ] as const) {
    assert.equal(actual, expected, label);
  }
  const diff = preview.diff as { field: string; before: unknown; after: unknown }[];
  assert.ok(diff.some((change) => change.field === "species" && change.before === null));
  assert.ok(diff.some((change) => change.field === "moves[1]"));
  assert.ok(diff.some((change) => change.field === "points.hp" && change.after === 32));
  assert.equal((preview.legality as { teamStatus: string }).teamStatus, "partial_valid");
  assert.equal((preview.legality as { summary: { errors: number } }).summary.errors, 0);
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
  for (const [label, actual, expected] of [
    ["nature", updatedSlot.nature, "bold"],
    ["def", updatedSlot.def, 10],
    ["moves.length", updatedSlot.moves.length, 4],
    ["moves[4]", updatedSlot.moves[3], null],
  ] as const) {
    assert.equal(actual, expected, label);
  }
  const updateDiff = updateExisting.diff as { field: string }[];
  assert.ok(updateDiff.some((change) => change.field === "moves[4]"));
  assert.equal(JSON.stringify(context.roster), originalJson);
});

test("preview_team_change rejects invalid budgets, unknown input, and reports proposed legality issues", async () => {
  const context = doublesContext();

  for (const [input, reason] of rejectedPreviewCases) {
    const result = await previewTeamChange(context, input, { resolver });
    assert.equal(result.status, "rejected");
    assert.equal(result.reason, reason);
  }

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

  const redirected = await getMetagameSnapshot(
    { battleFormat: "doubles" },
    {},
    {
      fetchImpl: (() => Promise.resolve(redirectedResponse())) as typeof fetch,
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
