import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { dex } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import {
  previewTeamChange,
  previewTeamChangeInputSchema,
} from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import {
  suggestOutputSchema,
  suggestTeamChange,
  suggestTeamChangeInputSchema,
} from "#vgclaw/lib/teams/advisor-tools/suggest.ts";
import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

const resolver = createFakeResolver();

type MoveTuple = [string | null, string | null, string | null, string | null];

function moveIds(slot: NonNullable<ReturnType<typeof makeSlot>>): MoveTuple {
  return slot.moves.map((move) => move?.id ?? null) as MoveTuple;
}

function doublesContext(
  roster = makeRoster([
    canonicalSlot(
      makeSlot("Venusaur", {
        ability: "Overgrow",
        item: "Leftovers",
        moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"],
        nature: "Modest",
        points: { hp: 2, spa: 32 },
      }),
    ),
  ]),
) {
  return { roster, battleFormat: "doubles" as const };
}

function whimsicottSlot() {
  return canonicalSlot(makeSlot("Whimsicott"));
}

function assertRejectedShape(result: Record<string, unknown>) {
  assert.deepEqual(Object.keys(result).sort(), ["message", "status", "version"]);
  assert.equal(result.version, 1);
  assert.equal(result.status, "rejected");
  assert.equal(typeof result.message, "string");
  assert.ok((result.message as string).length > 0);
}

test("suggest tool executes against the bound snapshot and returns schema-valid ready and rejected output", async () => {
  const roster = makeRoster([canonicalSlot(makeSlot("Venusaur"))]);
  const originalJson = JSON.stringify(roster);
  const tools = createAdvisorServerTools({ roster, battleFormat: "doubles" }, { resolver });
  const suggestTool = tools.find((tool) => tool.name === "suggest");
  assert.ok(suggestTool?.execute, "suggest tool must expose execute");

  const ready = (await suggestTool.execute({
    slot: 2,
    options: [
      {
        label: "  Add a full Whimsicott set  ",
        patch: { species: "Whimsicott", moves: moveIds(whimsicottSlot()) },
      },
    ],
  })) as Record<string, unknown>;
  assert.equal(suggestOutputSchema.safeParse(ready).success, true);
  assert.equal(ready.version, 2);
  assert.equal(ready.status, "ready");
  assert.equal(ready.slot, 2);
  const base = ready.base as { battleFormat: string; roster: unknown };
  assert.equal(base.battleFormat, "doubles");
  assert.equal(JSON.stringify(base.roster), originalJson);
  assert.equal("meta" in ready, false);
  const options = ready.options as Record<string, unknown>[];
  assert.equal(options.length, 1);
  assert.equal(options[0]?.label, "Add a full Whimsicott set");
  assert.equal(options[0]?.slotReset, true);
  const afterSlot = options[0]?.afterSlot as {
    id: string;
    moves: ({ id: string } | null)[];
  };
  assert.equal(afterSlot.id, "whimsicott");
  assert.deepEqual(
    afterSlot.moves.map((move) => move?.id ?? null),
    moveIds(whimsicottSlot()),
  );
  const effects = options[0]?.effects as {
    field: string;
    before: unknown;
    after: unknown;
  }[];
  assert.ok(Array.isArray(effects));
  const speciesEffect = effects.find((effect) => effect.field === "species");
  assert.ok(speciesEffect);
  assert.equal(speciesEffect!.before, null);
  assert.equal(speciesEffect!.after, "whimsicott");
  const expectedMoves = moveIds(whimsicottSlot());
  for (let index = 1; index <= 4; index += 1) {
    const moveEffect = effects.find((effect) => effect.field === `moves[${index}]`);
    if (expectedMoves[index - 1] === null) {
      assert.equal(moveEffect, undefined);
    } else {
      assert.ok(moveEffect, `expected an effect for moves[${index}]`);
      assert.equal(moveEffect!.before, null);
      assert.equal((moveEffect!.after as { id: string }).id, expectedMoves[index - 1]);
    }
  }
  assert.ok(Array.isArray(options[0]?.changes));
  assert.ok(Array.isArray(options[0]?.warnings));
  assert.equal("meta" in (options[0] ?? {}), false);
  assert.equal("legality" in (options[0] ?? {}), false);
  assert.equal(JSON.stringify(roster), originalJson);

  const rejected = (await suggestTool.execute({
    slot: 7,
    options: [{ label: "Invalid slot", patch: { species: "Whimsicott" } }],
  })) as Record<string, unknown>;
  assertRejectedShape(rejected);
  assert.match(rejected.message as string, /Invalid suggestion input/i);
});

test("preview and suggest accept atomic four-move patches and reject one invalid move without partial mutation", async () => {
  const context = doublesContext();
  const originalJson = JSON.stringify(context.roster);
  const originalSlot = canonicalSlot(
    makeSlot("Venusaur", {
      ability: "Overgrow",
      item: "Leftovers",
      moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"],
      nature: "Modest",
      points: { hp: 2, spa: 32 },
    }),
  );
  context.roster[0] = originalSlot;
  const moves = moveIds(originalSlot);
  const reversed = [moves[3], moves[2], moves[1], moves[0]] as MoveTuple;
  const originalJsonWithSlot = JSON.stringify(context.roster);

  const preview = await previewTeamChange(
    context,
    { slot: 1, patch: { moves: reversed } },
    { resolver },
  );
  assert.equal(preview.status, "preview");
  const previewAfter = preview.slotAfter as {
    id: string;
    moves: ({ id: string } | null)[];
    ability: { id: string } | null;
    item: { id: string } | null;
    nature: string;
    hp: number;
    spa: number;
  };
  assert.equal(previewAfter.id, originalSlot.id);
  assert.deepEqual(
    previewAfter.moves.map((move) => move?.id ?? null),
    reversed,
  );
  assert.equal(previewAfter.ability?.id, "overgrow");
  assert.equal(previewAfter.item?.id, "leftovers");
  assert.equal(previewAfter.nature, "modest");
  assert.equal(previewAfter.hp, 2);
  assert.equal(previewAfter.spa, 32);
  const previewDiff = preview.diff as { field: string }[];
  for (let index = 1; index <= 4; index += 1) {
    assert.ok(previewDiff.some((change) => change.field === `moves[${index}]`));
  }

  const invalidMoves = [moves[0], "Not A Move", moves[2], moves[3]] as MoveTuple;
  const rejectedPreview = await previewTeamChange(
    context,
    { slot: 1, patch: { moves: invalidMoves } },
    { resolver },
  );
  assert.equal(rejectedPreview.status, "rejected");
  assert.equal(rejectedPreview.after, null);
  assert.equal(JSON.stringify(context.roster), originalJsonWithSlot);

  const rejectedSuggest = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [
        { label: "Valid move set", patch: { moves: reversed } },
        { label: "Broken move set", patch: { moves: invalidMoves } },
      ],
    },
    { resolver },
  );
  assertRejectedShape(rejectedSuggest as unknown as Record<string, unknown>);
  assert.equal("options" in rejectedSuggest, false);
  assert.match((rejectedSuggest as { message: string }).message, /Option 2/);
  assert.match((rejectedSuggest as { message: string }).message, /move slot 2/i);
  assert.equal(JSON.stringify(context.roster), originalJsonWithSlot);

  assert.equal(
    previewTeamChangeInputSchema.safeParse({
      slot: 1,
      patch: { move: { index: 1, id: "protect" }, moves: reversed },
    }).success,
    false,
  );
  assert.equal(
    suggestTeamChangeInputSchema.safeParse({
      slot: 1,
      options: [
        {
          label: "Both move forms",
          patch: { move: { index: 1, id: "protect" }, moves: reversed },
        },
      ],
    }).success,
    false,
  );
  assert.equal(JSON.stringify(context.roster), originalJson);
  assert.notEqual(originalJson, "");
});

test("suggest rejects duplicate moves introduced by a full moveset or single move", async () => {
  const context = doublesContext();
  const slot = context.roster[0]!;
  const moves = moveIds(slot);
  const duplicateFull = [moves[0], moves[0], moves[2], moves[3]] as MoveTuple;
  const fullResult = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Duplicate full moveset", patch: { moves: duplicateFull } }],
    },
    { resolver },
  );
  assertRejectedShape(fullResult as unknown as Record<string, unknown>);
  assert.match((fullResult as { message: string }).message, /duplicate/i);

  const singleResult = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [
        {
          label: "Duplicate single move",
          patch: { move: { index: 2, id: moves[0] } },
        },
      ],
    },
    { resolver },
  );
  assertRejectedShape(singleResult as unknown as Record<string, unknown>);
  assert.match((singleResult as { message: string }).message, /duplicate/i);
});

test("suggest rejects no-op options and returns no partial options when any option fails", async () => {
  const context = doublesContext();
  const slot = context.roster[0]!;
  const moves = moveIds(slot);
  const noOp = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [{ label: "Same move", patch: { move: { index: 1, id: moves[0] } } }],
    },
    { resolver },
  );
  assertRejectedShape(noOp as unknown as Record<string, unknown>);
  assert.match((noOp as { message: string }).message, /does not change slot 1/i);

  const partial = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [
        { label: "Valid clear", patch: { move: { index: 4, id: null } } },
        { label: "No-op species", patch: { species: slot.id } },
      ],
    },
    { resolver },
  );
  assertRejectedShape(partial as unknown as Record<string, unknown>);
  assert.equal("options" in partial, false);
  assert.match((partial as { message: string }).message, /Option 2/);
});

test("single-move patches remain backward compatible in preview and suggest", async () => {
  const slot = canonicalSlot(
    makeSlot("Venusaur", { moves: ["Protect", "Sludge Bomb", "Giga Drain"] }),
  );
  const context = doublesContext(makeRoster([slot]));
  const preview = await previewTeamChange(
    context,
    { slot: 1, patch: { move: { index: 4, id: "Sleep Powder" } } },
    { resolver },
  );
  assert.equal(preview.status, "preview");
  const previewAfter = preview.slotAfter as { moves: ({ id: string } | null)[] };
  assert.equal(previewAfter.moves[3]?.id, "sleeppowder");

  const suggested = await suggestTeamChange(
    context,
    {
      slot: 1,
      options: [
        {
          label: "Add Sleep Powder in Move 4",
          patch: { move: { index: 4, id: "Sleep Powder" } },
        },
      ],
    },
    { resolver },
  );
  assert.equal(suggested.status, "ready");
  if (suggested.status !== "ready") {
    return;
  }
  assert.equal(suggested.version, 2);
  if (suggested.version !== 2) {
    return;
  }
  const { afterSlot } = suggested.options[0]!;
  assert.equal(afterSlot.moves[3]?.id, "sleeppowder");
  assert.equal(afterSlot.moves[0]?.id, "protect");
  assert.equal(afterSlot.moves[1]?.id, "sludgebomb");
  assert.equal(afterSlot.moves[2]?.id, "gigadrain");
  const option = suggested.options[0]!;
  assert.equal(option.slotReset, false);
  assert.deepEqual(option.effects, [
    { field: "moves[4]", before: null, after: { id: "sleeppowder" } },
  ]);
});

test("species replacement resets the slot before applying a full moveset or explicit fields", async () => {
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
  const originalJson = JSON.stringify(context.roster);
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
  if (suggested.status !== "ready") {
    return;
  }
  assert.equal(suggested.version, 2);
  if (suggested.version !== 2) {
    return;
  }
  assert.equal(JSON.stringify(suggested.base.roster), originalJson);
  const [resetOption, overrideOption] = suggested.options;
  assert.ok(resetOption && overrideOption);
  const expectedGender = dex.species.get("whimsicott").gender ?? null;
  const resetSlot = resetOption.afterSlot;
  assert.equal(resetSlot.id, "whimsicott");
  assert.equal(resetSlot.ability, null);
  assert.equal(resetSlot.item, null);
  assert.equal(resetSlot.nature, "hardy");
  assert.equal(resetSlot.nickname, "");
  assert.equal(resetSlot.gender, expectedGender);
  assert.equal(resetSlot.shiny, false);
  assert.equal(resetSlot.hp, 0);
  assert.equal(resetSlot.atk, 0);
  assert.equal(resetSlot.def, 0);
  assert.equal(resetSlot.spa, 0);
  assert.equal(resetSlot.spd, 0);
  assert.equal(resetSlot.spe, 0);
  assert.deepEqual(
    resetSlot.moves.map((move) => move?.id ?? null),
    whimsicottMoves,
  );
  assert.ok(resetOption.changes.some((change) => /Replace Venusaur with Whimsicott/i.test(change)));

  assert.equal(resetOption.slotReset, true);
  const resetSpeciesEffect = resetOption.effects.find((effect) => effect.field === "species");
  assert.ok(resetSpeciesEffect);
  if (resetSpeciesEffect?.field === "species") {
    assert.equal(resetSpeciesEffect.before, "venusaur");
    assert.equal(resetSpeciesEffect.after, "whimsicott");
  }
  for (let index = 1; index <= 4; index += 1) {
    const moveEffect = resetOption.effects.find((effect) => effect.field === `moves[${index}]`);
    if (whimsicottMoves[index - 1] === null) {
      assert.equal(moveEffect, undefined);
    } else {
      assert.ok(moveEffect, `expected an effect for moves[${index}]`);
      assert.equal(moveEffect!.before, null);
    }
  }

  const overrideSlot = overrideOption.afterSlot;
  assert.equal(overrideSlot.id, "whimsicott");
  assert.equal(overrideSlot.ability?.id, "prankster");
  assert.equal(overrideSlot.item?.id, "focussash");
  assert.equal(overrideSlot.nature, "timid");
  assert.equal(overrideSlot.hp, 32);
  assert.equal(overrideSlot.spe, 32);
  assert.equal(overrideSlot.atk, 0);
  assert.equal(overrideSlot.nickname, "");
  assert.equal(overrideSlot.shiny, false);
  assert.deepEqual(
    overrideSlot.moves.map((move) => move?.id ?? null),
    whimsicottMoves,
  );
  assert.ok(overrideOption.changes.some((change) => /Set ability to Prankster/i.test(change)));

  assert.equal(overrideOption.slotReset, true);
  const overrideSpeciesEffect = overrideOption.effects.find((effect) => effect.field === "species");
  assert.ok(overrideSpeciesEffect);
  if (overrideSpeciesEffect?.field === "species") {
    assert.equal(overrideSpeciesEffect.before, "venusaur");
    assert.equal(overrideSpeciesEffect.after, "whimsicott");
  }
  const overrideAbilityEffect = overrideOption.effects.find((effect) => effect.field === "ability");
  assert.ok(overrideAbilityEffect);
  if (overrideAbilityEffect?.field === "ability") {
    assert.equal(overrideAbilityEffect.before, null);
    assert.deepEqual(overrideAbilityEffect.after, { id: "prankster" });
  }
  const overrideItemEffect = overrideOption.effects.find((effect) => effect.field === "item");
  assert.ok(overrideItemEffect);
  if (overrideItemEffect?.field === "item") {
    assert.equal(overrideItemEffect.before, null);
    assert.deepEqual(overrideItemEffect.after, { id: "focussash" });
  }
  const overrideNatureEffect = overrideOption.effects.find((effect) => effect.field === "nature");
  assert.ok(overrideNatureEffect);
  if (overrideNatureEffect?.field === "nature") {
    assert.equal(overrideNatureEffect.before, "hardy");
    assert.equal(overrideNatureEffect.after, "timid");
  }
  const overrideHpEffect = overrideOption.effects.find((effect) => effect.field === "points.hp");
  assert.ok(overrideHpEffect);
  if (overrideHpEffect?.field === "points.hp") {
    assert.equal(overrideHpEffect.before, 0);
    assert.equal(overrideHpEffect.after, 32);
  }
  const overrideAtkEffect = overrideOption.effects.find((effect) => effect.field === "points.atk");
  assert.equal(overrideAtkEffect, undefined);
  assert.equal(JSON.stringify(context.roster), originalJson);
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
