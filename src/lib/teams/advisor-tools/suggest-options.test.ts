import assert from "node:assert/strict";
import { test } from "node:test";
import { dex, type ReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { suggestTeamChange } from "#vgclaw/lib/teams/advisor-tools/suggest.ts";
import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";
import {
  assertRejectedShape,
  doublesContext,
  moveIds,
  resolver,
  whimsicottSlot,
} from "#vgclaw/lib/teams/advisor-tools/suggest-helpers.ts";

function makeSpeciesReplacementScenario() {
  const venusaur = canonicalSlot(
    makeSlot("Venusaur", {
      ability: "Overgrow",
      item: "Leftovers",
      moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"],
      nature: "Timid",
      points: { hp: 10, spe: 10 },
    }),
  );
  venusaur.nickname = "Old";
  venusaur.gender = "M";
  venusaur.shiny = true;
  const context = doublesContext(makeRoster([venusaur]));
  return { context, originalJson: JSON.stringify(context.roster) };
}

test("species replacement resets the slot before applying a full moveset or explicit fields", async () => {
  const { context, originalJson } = makeSpeciesReplacementScenario();
  const whimsicottMoves = moveIds(whimsicottSlot());
  const suggested = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [
        {
          label: "Reset slot to Whimsicott",
          patch: { species: "Whimsicott", moves: whimsicottMoves },
        },
        {
          label: "Whimsicott with full overrides",
          patch: {
            species: "Whimsicott",
            ability: "Prankster",
            item: "Focus Sash",
            nature: "Timid",
            points: { hp: 32, spe: 32 },
            moves: whimsicottMoves,
          },
        },
      ],
    },
    { resolver },
  );
  assert.equal(suggested.status, "ready");
  assert.equal(suggested.version, 2);
  if (suggested.status !== "ready" || suggested.version !== 2) {
    return;
  }
  assert.equal(JSON.stringify(suggested.base.roster), originalJson);
  const [resetOption, overrideOption] = suggested.options;
  assert.ok(resetOption && overrideOption);
  const expectedGender = dex.species.get("whimsicott").gender ?? null;
  const resetSlot = resetOption.afterSlot;
  for (const [label, actual, expected] of [
    ["id", resetSlot.id, "whimsicott"],
    ["ability", resetSlot.ability, null],
    ["item", resetSlot.item, null],
    ["nature", resetSlot.nature, "hardy"],
    ["nickname", resetSlot.nickname, ""],
    ["gender", resetSlot.gender, expectedGender],
    ["shiny", resetSlot.shiny, false],
    ["hp", resetSlot.hp, 0],
    ["atk", resetSlot.atk, 0],
    ["def", resetSlot.def, 0],
    ["spa", resetSlot.spa, 0],
    ["spd", resetSlot.spd, 0],
    ["spe", resetSlot.spe, 0],
  ] as const) {
    assert.equal(actual, expected, label);
  }
  assert.deepEqual(
    resetSlot.moves.map((move) => move?.id ?? null),
    whimsicottMoves,
  );
  assert.ok(resetOption.changes.some((change) => /Replace Venusaur with Whimsicott/i.test(change)));

  assert.equal(resetOption.slotReset, true);
  const resetSpeciesEffect = resetOption.effects.find((effect) => effect.field === "species");
  assert.equal(resetSpeciesEffect?.before, "venusaur");
  assert.equal(resetSpeciesEffect?.after, "whimsicott");
  for (let index = 1; index <= 4; index += 1) {
    const moveEffect = resetOption.effects.find((effect) => effect.field === `moves[${index}]`);
    if (whimsicottMoves[index - 1] === null) {
      assert.equal(moveEffect, undefined);
    } else {
      assert.equal(moveEffect?.before, null);
    }
  }

  const overrideSlot = overrideOption.afterSlot;
  for (const [label, actual, expected] of [
    ["id", overrideSlot.id, "whimsicott"],
    ["ability", overrideSlot.ability?.id, "prankster"],
    ["item", overrideSlot.item?.id, "focussash"],
    ["nature", overrideSlot.nature, "timid"],
    ["hp", overrideSlot.hp, 32],
    ["spe", overrideSlot.spe, 32],
    ["atk", overrideSlot.atk, 0],
    ["nickname", overrideSlot.nickname, ""],
    ["shiny", overrideSlot.shiny, false],
  ] as const) {
    assert.equal(actual, expected, label);
  }
  assert.deepEqual(
    overrideSlot.moves.map((move) => move?.id ?? null),
    whimsicottMoves,
  );
  assert.ok(overrideOption.changes.some((change) => /Set ability to Prankster/i.test(change)));

  assert.equal(overrideOption.slotReset, true);
  for (const [field, before, after] of [
    ["species", "venusaur", "whimsicott"],
    ["ability", null, { id: "prankster" }],
    ["item", null, { id: "focussash" }],
    ["nature", "hardy", "timid"],
    ["points.hp", 0, 32],
  ] as const) {
    const effect = overrideOption.effects.find((candidate) => candidate.field === field) as
      | { field: string; before: unknown; after: unknown }
      | undefined;
    assert.ok(effect, `expected an effect for ${field}`);
    assert.equal(effect.before, before);
    assert.deepEqual(effect.after, after);
  }
  const overrideAtkEffect = overrideOption.effects.find((effect) => effect.field === "points.atk");
  assert.equal(overrideAtkEffect, undefined);
  assert.equal(JSON.stringify(context.roster), originalJson);
});

test("suggest omits pre-existing error-severity issues from option warnings", async () => {
  const baselineErrorSlot = canonicalSlot(
    makeSlot("Venusaur", {
      ability: "Overgrow",
      item: "Leftovers",
      moves: ["Protect", "Fake Out", "Giga Drain", "Sleep Powder"],
      nature: "Modest",
      points: { hp: 2, spa: 32 },
    }),
  );
  const duplicateItemSlot = canonicalSlot(makeSlot("Whimsicott", { item: "Leftovers" }));
  const context = doublesContext(makeRoster([baselineErrorSlot, duplicateItemSlot]));
  const result = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Change nature to Bold", patch: { nature: "Bold" } }],
    },
    { resolver },
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") {
    return;
  }
  const option = result.options[0]!;
  assert.equal(option.afterSlot.nature, "bold");
  assert.ok(
    option.warnings.every((warning) => !warning.includes("Fake Out")),
    `expected the pre-existing learnset error to be omitted, got: ${JSON.stringify(option.warnings)}`,
  );
  assert.ok(
    option.warnings.some((warning) => /Held item Leftovers appears in slots/.test(warning)),
    `expected the non-error warning to stay visible, got: ${JSON.stringify(option.warnings)}`,
  );
});

test("incomplete baseline teams and partial new sets are accepted with warnings", async () => {
  const incompleteBaseline = canonicalSlot(
    makeSlot("Venusaur", { ability: null, item: null, moves: [] }),
  );
  const baselineContext = doublesContext(makeRoster([incompleteBaseline]));
  const baselineResult = await suggestTeamChange(
    baselineContext,
    {
      slot: 1,
      options: [{ label: "Change nature only", patch: { nature: "Bold" } }],
    },
    { resolver },
  );
  assert.equal(baselineResult.status, "ready");
  if (baselineResult.status !== "ready") {
    return;
  }
  assert.equal(baselineResult.options[0]?.afterSlot.nature, "bold");
  assert.equal(baselineResult.options[0]?.afterSlot.ability, null);
  assert.equal(baselineResult.options[0]?.afterSlot.moves[0], null);
  assert.ok(baselineResult.options[0]!.warnings.length > 0);
  assert.equal(baselineResult.version, 2);
  if (baselineResult.version !== 2) {
    return;
  }
  const baselineOption = baselineResult.options[0]!;
  assert.equal(baselineOption.slotReset, false);
  assert.deepEqual(baselineOption.effects, [{ field: "nature", before: "hardy", after: "bold" }]);

  const sparseContext = doublesContext(makeRoster([canonicalSlot(makeSlot("Venusaur"))]));
  const added = await suggestTeamChange(
    sparseContext,
    {
      slot: 2,
      options: [{ label: "Add Whimsicott", patch: { species: "Whimsicott" } }],
    },
    { resolver },
  );
  assert.equal(added.status, "ready");
  if (added.status !== "ready") {
    return;
  }
  assert.equal(added.base.roster[1], null);
  const addedSlot = added.options[0]!.afterSlot;
  assert.equal(addedSlot.id, "whimsicott");
  assert.equal(addedSlot.ability, null);
  assert.equal(addedSlot.item, null);
  assert.equal(addedSlot.nature, "hardy");
  assert.deepEqual(addedSlot.moves, [null, null, null, null]);
  assert.ok(added.options[0]!.warnings.length > 0);
  assert.equal(added.version, 2);
  if (added.version !== 2) {
    return;
  }
  assert.equal(added.options[0]!.slotReset, true);
  assert.deepEqual(added.options[0]!.effects, [
    { field: "species", before: null, after: "whimsicott" },
  ]);
});

test("suggest rejects when the shared deadline expires before post-patch legality inspection", async () => {
  const base = createFakeResolver();
  let nowMs = 0;
  const expiring: ReferenceResolver = {
    ...base,
    resolveMove: (input, options) => {
      if (options?.canonicalEditorId !== true && input === "fakeout") {
        nowMs = 101;
      }
      return base.resolveMove(input, options);
    },
  };
  const context = doublesContext();
  const result = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Illegal Fake Out", patch: { move: { index: 1, id: "Fake Out" } } }],
    },
    { resolver: expiring, resolutionTimeoutMs: 100, resolutionNow: () => nowMs },
  );
  assertRejectedShape(result as unknown as Record<string, unknown>);
  assert.match((result as { message: string }).message, /Option 1/);
  assert.match(
    (result as { message: string }).message,
    /could not be verified|cannot verify|could not be resolved/i,
  );
});

test("suggest changes species fail closed when another slot has an unknown baseline species", async () => {
  const context = doublesContext(
    makeRoster([
      canonicalSlot(makeSlot("Venusaur")),
      { ...canonicalSlot(makeSlot("Whimsicott")), id: "mysteryspecies" },
    ]),
  );
  const result = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Replace with Whimsicott", patch: { species: "Whimsicott" } }],
    },
    { resolver },
  );
  assertRejectedShape(result as unknown as Record<string, unknown>);
  assert.match((result as { message: string }).message, /Option 1/);
  assert.match((result as { message: string }).message, /species/i);
});

test("suggest preserves unrelated baseline unknown references on other slots", async () => {
  const unknownMoveSlot = {
    ...canonicalSlot(makeSlot("Whimsicott")),
    moves: [{ id: "mysterymove" }, null, null, null] as [
      { id: string } | null,
      { id: string } | null,
      { id: string } | null,
      { id: string } | null,
    ],
  };
  const context = doublesContext(
    makeRoster([canonicalSlot(makeSlot("Venusaur")), unknownMoveSlot]),
  );
  const result = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Set nature to Bold", patch: { nature: "Bold" } }],
    },
    { resolver },
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") {
    return;
  }
  assert.equal(result.options[0]?.afterSlot.nature, "bold");
  assert.equal(result.base.roster[1]?.moves[0]?.id, "mysterymove");
});

test("suggest rejects changes that depend on a baseline unknown species but preserves unrelated edits", async () => {
  const context = doublesContext(
    makeRoster([{ ...canonicalSlot(makeSlot("Venusaur")), id: "mysteryspecies" }]),
  );
  const natureOnly = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Set nature to Bold", patch: { nature: "Bold" } }],
    },
    { resolver },
  );
  assert.equal(natureOnly.status, "ready");

  const moveChange = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Clear Move 4", patch: { move: { index: 4, id: null } } }],
    },
    { resolver },
  );
  assertRejectedShape(moveChange as unknown as Record<string, unknown>);
  assert.match((moveChange as { message: string }).message, /species/i);
});

test("suggest shares one bounded resolver across options and coalesces repeated references", async () => {
  const base = createFakeResolver();
  let tailwindCalls = 0;
  const counting: ReferenceResolver = {
    ...base,
    resolveMove: (input, options) => {
      if (input === "Tailwind") {
        tailwindCalls += 1;
      }
      return base.resolveMove(input, options);
    },
  };
  const context = doublesContext(makeRoster([canonicalSlot(makeSlot("Venusaur"))]));
  const result = await suggestTeamChange(
    context,
    {
      slot: 2,
      options: [
        {
          label: "Whimsicott Tailwind",
          patch: {
            species: "Whimsicott",
            moves: ["Tailwind", null, null, null],
          },
        },
        {
          label: "Whimsicott Tailwind with Protect",
          patch: {
            species: "Whimsicott",
            moves: ["Tailwind", "Protect", null, null],
          },
        },
      ],
    },
    { resolver: counting },
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") {
    return;
  }
  assert.equal(result.options.length, 2);
  assert.equal(tailwindCalls, 1);
});
