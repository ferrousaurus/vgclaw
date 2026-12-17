import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySuggestion,
  getSuggestionState,
  suggestionGroupSchema,
  type SuggestionGroup,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import type { RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { proposeSlotPatch } from "#vgclaw/lib/teams/advisor-tools/roster-patch.ts";
import { getSharedReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

function makeSlot(id = "feraligatr"): NonNullable<RosterSlot> {
  return {
    id,
    ability: null,
    moves: [null, null, null, null],
    item: null,
    nature: "hardy",
    nickname: "",
    gender: "M",
    shiny: false,
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
  };
}

function fixture(): SuggestionGroup {
  return {
    version: 1,
    status: "ready",
    slot: 1,
    base: {
      battleFormat: "doubles",
      roster: [makeSlot(), makeSlot("incineroar"), null, null, null, null],
    },
    options: [
      {
        label: "Use a physical attacking moveset",
        afterSlot: {
          ...makeSlot(),
          moves: [{ id: "protect" }, { id: "liquidation" }, { id: "icepunch" }, { id: "crunch" }],
        },
        changes: ["Replace all four moves."],
        warnings: [],
      },
      {
        label: "Use Dragon Dance",
        afterSlot: { ...makeSlot(), moves: [{ id: "dragondance" }, null, null, null] },
        changes: ["Set Move 1 to Dragon Dance."],
        warnings: [],
      },
    ],
  };
}

test("versioned suggestions survive JSON storage and reject malformed or unsafe slots", () => {
  const group = fixture();
  assert.deepEqual(suggestionGroupSchema.parse(JSON.parse(JSON.stringify(group))), group);
  assert.equal(suggestionGroupSchema.safeParse({ ...group, version: 2 }).success, false);
  assert.equal(suggestionGroupSchema.safeParse({ ...group, slot: 0 }).success, false);
  assert.equal(suggestionGroupSchema.safeParse({ ...group, options: [] }).success, false);
  assert.equal(
    suggestionGroupSchema.safeParse({ ...group, options: Array(4).fill(group.options[0]) }).success,
    false,
  );
  const invalid = structuredClone(group);
  invalid.options[0].afterSlot.moves[0] = { id: "https://pokeapi.co/api/v2/move/182/" };
  assert.equal(suggestionGroupSchema.safeParse(invalid).success, false);
  invalid.options[0].afterSlot = { ...makeSlot(), hp: 32, atk: 32, spe: 32 };
  assert.equal(suggestionGroupSchema.safeParse(invalid).success, false);
});

test("applying a full moveset changes only its slot and never mutates the saved proposal", () => {
  const group = fixture();
  const original = structuredClone(group);
  assert.equal(getSuggestionState(group, 0, group.base), "ready");
  const result = applySuggestion(group.base, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") return;
  assert.deepEqual(result.roster[0], group.options[0].afterSlot);
  assert.deepEqual(result.roster.slice(1), original.base.roster.slice(1));
  assert.deepEqual(group, original);
  assert.notEqual(result.roster, group.base.roster);
});

test("sibling alternatives remain switchable and repeated clicks are idempotent", () => {
  const group = fixture();
  const result = applySuggestion(group.base, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") return;
  const current: AdvisorContext = { ...group.base, roster: result.roster };
  assert.equal(getSuggestionState(group, 0, current), "already-matches");
  assert.equal(applySuggestion(current, group, 0).status, "already-matches");
  assert.equal(getSuggestionState(group, 1, current), "ready");
  const second = applySuggestion(current, group, 1);
  assert.equal(second.status, "applied");
  if (second.status !== "applied") return;
  assert.deepEqual(second.roster[0], group.options[1].afterSlot);
  assert.equal(getSuggestionState(group, 0, { ...current, roster: second.roster }), "ready");
});

test("manual edits, imports, and format changes cannot be overwritten by an old suggestion", () => {
  const group = fixture();
  const otherSlot = structuredClone(group.base);
  otherSlot.roster[1]!.nickname = "Manual edit";
  const sameSlot = structuredClone(group.base);
  sameSlot.roster[0]!.item = { id: "leftovers" };
  const cleared = structuredClone(group.base);
  cleared.roster[0] = null;
  for (const current of [
    otherSlot,
    sameSlot,
    cleared,
    { ...group.base, battleFormat: "singles" as const },
  ]) {
    const before = structuredClone(current);
    assert.equal(getSuggestionState(group, 0, current), "stale");
    assert.equal(applySuggestion(current, group, 0).status, "stale");
    assert.deepEqual(current, before);
  }
});

test("matching is based on values after reload, not object identity or key order", () => {
  const group = fixture();
  const slot = group.base.roster[0]!;
  const current = structuredClone(group.base);
  current.roster[0] = Object.fromEntries(Object.entries(slot).reverse()) as NonNullable<RosterSlot>;
  assert.equal(getSuggestionState(group, 0, current), "ready");
  current.roster[0] = structuredClone(group.options[0].afterSlot);
  assert.equal(getSuggestionState(group, 0, current), "already-matches");
  current.roster[1]!.nickname = "Another edit";
  assert.equal(getSuggestionState(group, 0, current), "already-matches");
  assert.equal(getSuggestionState(group, 1, current), "stale");
});

test("unavailable editors, invalid option indexes, and malformed payloads never apply", () => {
  const group = fixture();
  assert.equal(getSuggestionState(group, 0, undefined), "unavailable");
  for (const index of [-1, 0.5, 2, NaN, Infinity]) {
    assert.equal(applySuggestion(group.base, group, index).status, "unavailable");
  }
  assert.equal(applySuggestion(group.base, { ...group, version: 2 }, 0).status, "invalid");
});

test("a Pokemon notes edit makes an older proposal stale instead of overwriting notes", () => {
  const group = fixture();
  const current = structuredClone(group.base);
  current.roster[0]!.notes = "Keep this Pokemon healthy.";
  assert.equal(applySuggestion(current, group, 0).status, "stale");
  assert.equal(current.roster[0]!.notes, "Keep this Pokemon healthy.");
});

test("Advisor set proposals preserve Pokemon notes, while species replacement clears them", async () => {
  const context = fixture().base;
  context.roster[0]!.notes = "Save for the late game.";
  context.roster[1]!.notes = "Lead into physical attackers.";
  const resolver = getSharedReferenceResolver();
  const setChange = await proposeSlotPatch(
    context,
    { slot: 1, patch: { nature: "adamant" } },
    resolver,
  );
  assert.equal(setChange.status, "applied");
  if (setChange.status === "applied") {
    assert.equal(setChange.afterSlot.notes, context.roster[0]!.notes);
    assert.equal(setChange.afterRoster[1]?.notes, context.roster[1]!.notes);
  }
  const replacement = await proposeSlotPatch(
    context,
    { slot: 1, patch: { species: "garchomp" } },
    resolver,
  );
  assert.equal(replacement.status, "applied");
  if (replacement.status === "applied") {
    assert.equal(replacement.afterSlot.notes ?? "", "");
    assert.equal(replacement.afterRoster[1]?.notes, context.roster[1]!.notes);
    assert.ok(replacement.changes.some((change) => change.includes("notes")));
  }
});

test("a species replacement applies the validated reset slot without retaining old set fields", () => {
  const group = fixture();
  group.base.roster[0] = { ...makeSlot(), item: { id: "leftovers" }, hp: 20, nickname: "Old slot" };
  group.options[0].afterSlot = makeSlot("garchomp");
  const result = applySuggestion(group.base, group, 0);
  assert.equal(result.status, "applied");
  if (result.status === "applied") assert.deepEqual(result.roster[0], makeSlot("garchomp"));
});
