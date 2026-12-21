import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySuggestion,
  evaluateSuggestion,
  getSuggestionState,
  legacySuggestionReason,
  suggestionGroupSchema,
  type SuggestionGroup,
  type SuggestionGroupV2,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { proposeSlotPatch } from "#vgclaw/lib/teams/advisor-tools/roster-patch.ts";
import { getSharedReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

type SlotOverrides = {
  moves?: (string | null)[];
  ability?: string | null;
  item?: string | null;
  nature?: string;
  nickname?: string;
  notes?: string;
  points?: Partial<Record<"hp" | "atk" | "def" | "spa" | "spd" | "spe", number>>;
};

function makeSlot(id: string, overrides: SlotOverrides = {}): NonNullable<RosterSlot> {
  const moves = overrides.moves ?? [null, null, null, null];
  const [firstMove = null, secondMove = null, thirdMove = null, fourthMove = null] = moves;
  const ability = overrides.ability ?? null;
  const item = overrides.item ?? null;
  const points = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...overrides.points };
  return {
    id,
    ability: ability === null ? null : { id: ability },
    moves: [
      firstMove === null ? null : { id: firstMove },
      secondMove === null ? null : { id: secondMove },
      thirdMove === null ? null : { id: thirdMove },
      fourthMove === null ? null : { id: fourthMove },
    ],
    item: item === null ? null : { id: item },
    nature: overrides.nature ?? "hardy",
    nickname: overrides.nickname ?? "",
    ...(overrides.notes === undefined ? {} : { notes: overrides.notes }),
    gender: "M",
    shiny: false,
    ...points,
  };
}

function makeRoster(slots: (NonNullable<RosterSlot> | null)[]): Roster {
  return [
    slots[0] ?? null,
    slots[1] ?? null,
    slots[2] ?? null,
    slots[3] ?? null,
    slots[4] ?? null,
    slots[5] ?? null,
  ];
}

function contextOf(
  roster: Roster,
  battleFormat: "doubles" | "singles" = "doubles",
): AdvisorContext {
  return { battleFormat, roster };
}

// --- Fixtures modeled on the advisor's example suggestions ---------------------

/** "Replace Sableye's Quash with Encore." */
const sableyeMoves = ["quash", "knockoff", "recover", "willowisp"] as const;

function quashToEncoreGroup(): SuggestionGroupV2 {
  return {
    version: 2,
    status: "ready",
    slot: 1,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([
        makeSlot("sableye", { moves: [...sableyeMoves] }),
        makeSlot("incineroar"),
      ]),
    },
    options: [
      {
        label: "Replace Sableye's Quash with Encore.",
        effects: [{ field: "moves[1]", before: { id: "quash" }, after: { id: "encore" } }],
        slotReset: false,
        afterSlot: makeSlot("sableye", { moves: ["encore", "knockoff", "recover", "willowisp"] }),
        changes: ["Set Move 1 to Encore."],
        warnings: [],
      },
    ],
  };
}

/** "Replace Volcarona with Mousehold." (species replacement resets the slot) */
function volcaronaToMouseholdGroup(): SuggestionGroupV2 {
  return {
    version: 2,
    status: "ready",
    slot: 1,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([
        makeSlot("volcarona", {
          moves: ["fireblast", "bugbuzz", "protect", "quiverdance"],
          nickname: "Moth",
          notes: "Save for late game.",
        }),
      ]),
    },
    options: [
      {
        label: "Replace Volcarona with Mousehold.",
        effects: [
          { field: "species", before: "volcarona", after: "mousehold" },
          { field: "moves[1]", before: null, after: { id: "encore" } },
          { field: "moves[2]", before: null, after: { id: "protect" } },
        ],
        slotReset: true,
        afterSlot: makeSlot("mousehold", { moves: ["encore", "protect", null, null] }),
        changes: ["Replace Volcarona with Mousehold and reset unpatched slot fields."],
        warnings: [],
      },
    ],
  };
}

/** "Lower Feraligatr's Attack Stat Points from 32 to 26." */
function feraligatrPointsGroup(): SuggestionGroupV2 {
  const moves = ["protect", "liquidation", "icepunch", "crunch"] as const;
  return {
    version: 2,
    status: "ready",
    slot: 2,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([
        makeSlot("incineroar"),
        makeSlot("feraligatr", { moves: [...moves], points: { atk: 32 } }),
      ]),
    },
    options: [
      {
        label: "Lower Feraligatr's Attack Stat Points from 32 to 26.",
        effects: [{ field: "points.atk", before: 32, after: 26 }],
        slotReset: false,
        afterSlot: makeSlot("feraligatr", { moves: [...moves], points: { atk: 26 } }),
        changes: ["Set stat points: atk 26."],
        warnings: [],
      },
    ],
  };
}

function v1Group(): SuggestionGroup {
  return {
    version: 1,
    status: "ready",
    slot: 1,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([makeSlot("feraligatr"), makeSlot("incineroar")]),
    },
    options: [
      {
        label: "Use a physical attacking moveset",
        afterSlot: makeSlot("feraligatr", {
          moves: ["protect", "liquidation", "icepunch", "crunch"],
        }),
        changes: ["Replace all four moves."],
        warnings: [],
      },
    ],
  };
}

// --- Contract validation -------------------------------------------------------

test("versioned groups survive JSON storage and v2 effects must be consistent", () => {
  const group = quashToEncoreGroup();
  assert.deepEqual(
    // eslint-disable-next-line unicorn/prefer-structured-clone -- deliberately asserts JSON storage round-trip normalization
    suggestionGroupSchema.parse(JSON.parse(JSON.stringify(group))),
    // eslint-disable-next-line unicorn/prefer-structured-clone -- deliberately asserts JSON storage round-trip normalization
    JSON.parse(JSON.stringify(group)),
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
