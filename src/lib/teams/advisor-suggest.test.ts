import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySuggestion,
  evaluateSuggestion,
  getSuggestionState,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import {
  contextOf,
  feraligatrPointsGroup,
  makeRoster,
  makeSlot,
  quashToEncoreGroup,
  sableyeMoves,
  volcaronaToMouseholdGroup,
} from "#vgclaw/lib/teams/advisor-suggest-helpers.ts";

// --- Example 1: "Replace Sableye's Quash with Encore." -----------------------

test("a move replacement applies on the live slot and stays valid through unrelated edits", () => {
  const group = quashToEncoreGroup();
  const current: AdvisorContext = {
    battleFormat: "doubles",
    roster: makeRoster([
      makeSlot("sableye", { moves: [...sableyeMoves], notes: "Keep healthy." }),
      makeSlot("incineroar", { nickname: "Big Cat" }),
    ]),
  };
  const before = structuredClone(current);

  assert.equal(getSuggestionState(group, 0, current), "ready");
  const result = applySuggestion(current, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") {
    return;
  }
  assert.deepEqual(result.roster[0]!.moves, [
    { id: "encore" },
    { id: "knockoff" },
    { id: "recover" },
    { id: "willowisp" },
  ]);
  // Unrelated live edits survive the apply.
  assert.equal(result.roster[0]!.notes, "Keep healthy.");
  assert.equal(result.roster[1]!.nickname, "Big Cat");
  assert.deepEqual(current, before);

  const applied: AdvisorContext = { battleFormat: "doubles", roster: result.roster };
  assert.equal(getSuggestionState(group, 0, applied), "already-matches");
  assert.equal(applySuggestion(applied, group, 0).status, "already-matches");
});

test("a move replacement disables with a specific reason once it stops applying", () => {
  const group = quashToEncoreGroup();

  const quashReplaced = contextOf(
    makeRoster([makeSlot("sableye", { moves: ["taunt", "knockoff", "recover", "willowisp"] })]),
  );
  assert.deepEqual(evaluateSuggestion(group, 0, quashReplaced), {
    state: "stale",
    reason: "No longer has Quash in Move 1.",
  });
  assert.equal(applySuggestion(quashReplaced, group, 0).status, "stale");

  const encoreAlreadyKnown = contextOf(
    makeRoster([makeSlot("sableye", { moves: ["quash", "knockoff", "encore", "willowisp"] })]),
  );
  assert.deepEqual(evaluateSuggestion(group, 0, encoreAlreadyKnown), {
    state: "stale",
    reason: "Encore is already known.",
  });

  const sableyeGone = contextOf(makeRoster([null]));
  assert.deepEqual(evaluateSuggestion(group, 0, sableyeGone), {
    state: "stale",
    reason: "Sableye is no longer in Slot 1.",
  });

  const differentSpecies = contextOf(makeRoster([makeSlot("moltres")]));
  assert.equal(evaluateSuggestion(group, 0, differentSpecies).state, "stale");

  const formatChanged = contextOf(
    makeRoster([makeSlot("sableye", { moves: [...sableyeMoves] })]),
    "singles",
  );
  assert.deepEqual(evaluateSuggestion(group, 0, formatChanged), {
    state: "stale",
    reason: "The battle format changed since this suggestion.",
  });

  // eslint-disable-next-line unicorn/no-useless-undefined -- third parameter is required and undefined exercises the no-editor path
  const noEditor = evaluateSuggestion(group, 0, undefined);
  assert.deepEqual(noEditor, { state: "unavailable", reason: null });
});

// --- Example 2: "Replace Volcarona with Mousehold." ---------------------------

test("a species replacement pastes the canonical reset slot while the species is pending", () => {
  const group = volcaronaToMouseholdGroup();
  const current = group.base;
  assert.equal(getSuggestionState(group, 0, current), "ready");

  const result = applySuggestion(current, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") {
    return;
  }
  assert.deepEqual(result.roster[0], group.options[0]!.afterSlot);
  assert.equal(result.roster[0]!.id, "mousehold");
  // A reset discards the replaced Pokémon's data, like the editor's change.
  assert.equal(result.roster[0]!.nickname, "");
  assert.equal(result.roster[0]!.notes, undefined);

  assert.equal(getSuggestionState(group, 0, contextOf(result.roster)), "already-matches");
});

test("a species replacement disables once the recorded Pokémon leaves the slot", () => {
  const group = volcaronaToMouseholdGroup();

  const cleared = contextOf(makeRoster([null]));
  assert.deepEqual(evaluateSuggestion(group, 0, cleared), {
    state: "stale",
    reason: "Volcarona is no longer in Slot 1.",
  });
  assert.equal(applySuggestion(cleared, group, 0).status, "stale");

  const replaced = contextOf(makeRoster([makeSlot("moltres")]));
  assert.deepEqual(evaluateSuggestion(group, 0, replaced), {
    state: "stale",
    reason: "Volcarona is no longer in Slot 1.",
  });
});

test("a species the trainer already set by hand finishes the remaining effects on the live slot", () => {
  const group = volcaronaToMouseholdGroup();

  // The trainer replaced Volcarona themselves and already picked Encore;
  // only Move 2 (Protect) is still pending, and their nickname must survive.
  const partiallyApplied = contextOf(
    makeRoster([makeSlot("mousehold", { moves: ["encore", null, null, null], nickname: "New" })]),
  );
  assert.equal(getSuggestionState(group, 0, partiallyApplied), "ready");
  const result = applySuggestion(partiallyApplied, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") {
    return;
  }
  assert.deepEqual(result.roster[0]!.moves, [{ id: "encore" }, { id: "protect" }, null, null]);
  assert.equal(result.roster[0]!.nickname, "New");
  assert.equal(getSuggestionState(group, 0, contextOf(result.roster)), "already-matches");

  // A manual set that conflicts with the recorded changes disables the option.
  const conflicting = contextOf(
    makeRoster([makeSlot("mousehold", { moves: ["taunt", null, null, null] })]),
  );
  assert.deepEqual(evaluateSuggestion(group, 0, conflicting), {
    state: "stale",
    reason: "Move 1 is no longer empty.",
  });
});

// --- Example 3: "Lower Feraligatr's Attack Stat Points from 32 to 26." --------

test("a stat-point change follows the recorded baseline and preserves other live stats", () => {
  const group = feraligatrPointsGroup();
  const current: AdvisorContext = contextOf(
    makeRoster([
      makeSlot("incineroar"),
      makeSlot("feraligatr", {
        moves: ["protect", "liquidation", "icepunch", "crunch"],
        points: { atk: 32, def: 12 },
      }),
    ]),
  );

  assert.equal(getSuggestionState(group, 0, current), "ready");
  const result = applySuggestion(current, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") {
    return;
  }
  assert.equal(result.roster[1]!.atk, 26);
  assert.equal(result.roster[1]!.def, 12);

  const alreadyLowered = contextOf(
    makeRoster([null, makeSlot("feraligatr", { points: { atk: 26 }, nickname: "Gator" })]),
  );
  assert.equal(getSuggestionState(group, 0, alreadyLowered), "already-matches");

  const baselineMoved = contextOf(
    makeRoster([null, makeSlot("feraligatr", { points: { atk: 20 } })]),
  );
  assert.deepEqual(evaluateSuggestion(group, 0, baselineMoved), {
    state: "stale",
    reason: "Attack points are no longer 32.",
  });
  assert.equal(applySuggestion(baselineMoved, group, 0).status, "stale");

  const pokemonMoved = contextOf(makeRoster([null, makeSlot("moltres")]));
  assert.deepEqual(evaluateSuggestion(group, 0, pokemonMoved), {
    state: "stale",
    reason: "Feraligatr is no longer in Slot 2.",
  });
});

// --- Sibling options become one-shot ------------------------------------------

test("applying one alternative breaks the preconditions of its siblings", () => {
  const group = quashToEncoreGroup();
  const sibling = structuredClone(group.options[0]!);
  sibling.label = "Replace Sableye's Quash with Taunt.";
  sibling.effects = [{ field: "moves[1]", before: { id: "quash" }, after: { id: "taunt" } }];
  sibling.afterSlot = makeSlot("sableye", { moves: ["taunt", "knockoff", "recover", "willowisp"] });
  group.options.push(sibling);

  const current = group.base;
  assert.equal(getSuggestionState(group, 0, current), "ready");
  assert.equal(getSuggestionState(group, 1, current), "ready");

  const result = applySuggestion(current, group, 0);
  assert.equal(result.status, "applied");
  if (result.status !== "applied") {
    return;
  }
  const afterApply = contextOf(result.roster);
  assert.equal(getSuggestionState(group, 0, afterApply), "already-matches");
  assert.deepEqual(evaluateSuggestion(group, 1, afterApply), {
    state: "stale",
    reason: "No longer has Quash in Move 1.",
  });
  assert.equal(applySuggestion(afterApply, group, 1).status, "stale");
});
