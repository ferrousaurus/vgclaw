import assert from "node:assert/strict";
import { test } from "node:test";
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
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";
import {
  assertRejectedShape,
  doublesContext,
  moveIds,
  resolver,
  type MoveTuple,
  whimsicottSlot,
} from "#vgclaw/lib/teams/advisor-tools/suggest-helpers.ts";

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
  for (const [actual, expected] of [
    [suggestOutputSchema.safeParse(ready).success, true],
    [ready.version, 2],
    [ready.status, "ready"],
    [ready.slot, 2],
    [(ready.base as { battleFormat: string }).battleFormat, "doubles"],
    [JSON.stringify((ready.base as { roster: unknown }).roster), originalJson],
    ["meta" in ready, false],
  ] as const) {
    assert.equal(actual, expected);
  }
  const options = ready.options as Record<string, unknown>[];
  for (const [actual, expected] of [
    [options.length, 1],
    [options[0]?.label, "Add a full Whimsicott set"],
    [options[0]?.slotReset, true],
  ] as const) {
    assert.equal(actual, expected);
  }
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
