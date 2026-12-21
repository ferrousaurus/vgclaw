import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySuggestion,
  evaluateSuggestion,
  getSuggestionState,
  legacySuggestionReason,
  suggestionGroupSchema,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import { proposeSlotPatch } from "#vgclaw/lib/teams/advisor-tools/roster-patch.ts";
import { getSharedReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  contextOf,
  makeRoster,
  makeSlot,
  quashToEncoreGroup,
  v1Group,
  volcaronaToMouseholdGroup,
} from "#vgclaw/lib/teams/advisor-suggest-helpers.ts";

// --- Contract validation -------------------------------------------------------

test("versioned groups survive JSON storage and v2 effects must be consistent", () => {
  const group = quashToEncoreGroup();
  assert.deepEqual(
    /* eslint-disable unicorn/prefer-structured-clone -- deliberately asserts JSON storage round-trip normalization */
    // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone -- deliberately asserts JSON storage round-trip normalization
    suggestionGroupSchema.parse(JSON.parse(JSON.stringify(group))),
    /* eslint-enable unicorn/prefer-structured-clone */
    /* eslint-disable unicorn/prefer-structured-clone -- deliberately asserts JSON storage round-trip normalization */
    // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone -- deliberately asserts JSON storage round-trip normalization
    JSON.parse(JSON.stringify(group)),
    /* eslint-enable unicorn/prefer-structured-clone */
  );
  assert.equal(suggestionGroupSchema.safeParse(v1Group()).success, true);
  assert.equal(suggestionGroupSchema.safeParse({ ...group, version: 3 }).success, false);

  const noEffects = structuredClone(group);
  noEffects.options[0]!.effects = [];
  assert.equal(suggestionGroupSchema.safeParse(noEffects).success, false);

  const noOpEffect = structuredClone(group);
  noOpEffect.options[0]!.effects = [
    { field: "moves[1]", before: { id: "quash" }, after: { id: "quash" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(noOpEffect).success, false);

  const afterMismatch = structuredClone(group);
  afterMismatch.options[0]!.effects = [
    { field: "moves[1]", before: { id: "quash" }, after: { id: "taunt" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(afterMismatch).success, false);

  const beforeMismatch = structuredClone(group);
  beforeMismatch.options[0]!.effects = [
    { field: "moves[1]", before: { id: "taunt" }, after: { id: "encore" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(beforeMismatch).success, false);

  const straySpeciesEffect = structuredClone(group);
  straySpeciesEffect.options[0]!.effects = [
    { field: "species", before: "sableye", after: "sableye" },
    { field: "moves[1]", before: { id: "quash" }, after: { id: "encore" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(straySpeciesEffect).success, false);

  const resetWithoutSpecies = structuredClone(volcaronaToMouseholdGroup());
  resetWithoutSpecies.options[0]!.effects = [
    { field: "moves[1]", before: null, after: { id: "encore" } },
    { field: "moves[2]", before: null, after: { id: "protect" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(resetWithoutSpecies).success, false);

  const resetBeforeMustBeDefaults = structuredClone(volcaronaToMouseholdGroup());
  resetBeforeMustBeDefaults.options[0]!.effects = [
    { field: "species", before: "volcarona", after: "mousehold" },
    { field: "moves[1]", before: { id: "fireblast" }, after: { id: "encore" } },
    { field: "moves[2]", before: null, after: { id: "protect" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(resetBeforeMustBeDefaults).success, false);

  const resetWithTwoSpecies = structuredClone(volcaronaToMouseholdGroup());
  resetWithTwoSpecies.options[0]!.effects = [
    { field: "species", before: "volcarona", after: "mousehold" },
    { field: "species", before: "volcarona", after: "moltres" },
    { field: "moves[1]", before: null, after: { id: "encore" } },
    { field: "moves[2]", before: null, after: { id: "protect" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(resetWithTwoSpecies).success, false);

  const resetSpeciesBeforeMismatch = structuredClone(volcaronaToMouseholdGroup());
  resetSpeciesBeforeMismatch.options[0]!.effects = [
    { field: "species", before: "moltres", after: "mousehold" },
    { field: "moves[1]", before: null, after: { id: "encore" } },
    { field: "moves[2]", before: null, after: { id: "protect" } },
  ];
  assert.equal(suggestionGroupSchema.safeParse(resetSpeciesBeforeMismatch).success, false);

  const emptyBaseSlot = structuredClone(quashToEncoreGroup());
  emptyBaseSlot.base.roster[0] = null;
  assert.equal(suggestionGroupSchema.safeParse(emptyBaseSlot).success, false);
});

// --- Version-1 groups are read-only -------------------------------------------

test("legacy version-1 suggestions render but never apply", () => {
  const group = v1Group();
  const current = group.base;
  assert.equal(getSuggestionState(group, 0, current), "unavailable");
  assert.equal(applySuggestion(current, group, 0).status, "unavailable");
  assert.deepEqual(evaluateSuggestion(group, 0, current), {
    state: "unavailable",
    reason: legacySuggestionReason,
  });
  assert.equal(legacySuggestionReason.includes("older format"), true);
});

// --- Defensive behavior --------------------------------------------------------

test("unavailable editors, invalid option indexes, and malformed payloads never apply", () => {
  const group = quashToEncoreGroup();
  // eslint-disable-next-line unicorn/no-useless-undefined -- third parameter is required and undefined exercises the no-editor path
  assert.equal(getSuggestionState(group, 0, undefined), "unavailable");
  for (const index of [-1, 0.5, 1, NaN, Infinity]) {
    assert.equal(applySuggestion(group.base, group, index).status, "unavailable");
  }
  assert.equal(applySuggestion(group.base, { ...group, version: 3 }, 0).status, "invalid");
  assert.equal(applySuggestion(group.base, "not a group", 0).status, "invalid");
  const before = structuredClone(group.base);
  applySuggestion(group.base, { ...group, options: structuredClone(group.options) }, 0);
  assert.deepEqual(group.base, before);
});

// --- Server patch behavior the contract relies on ------------------------------

test("Advisor set proposals preserve Pokemon notes, while species replacement clears them", async () => {
  const context = contextOf(
    makeRoster([
      makeSlot("feraligatr", { notes: "Save for the late game." }),
      makeSlot("incineroar", { notes: "Lead into physical attackers." }),
    ]),
  );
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
  const group = volcaronaToMouseholdGroup();
  const result = applySuggestion(group.base, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") {
    return;
  }
  assert.deepEqual(result.roster[0], group.options[0]!.afterSlot);
  assert.equal(result.roster[0]!.item, null);
  assert.equal(result.roster[0]!.nature, "hardy");
});
