import { rosterSchema, type Roster, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { z } from "zod";
import { statKeys, type StatKey } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { dex, type ReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  proposePoints,
  rejectedPatch,
  resolvePatchReferences,
  resolveSpeciesPatch,
  type ResolvedMovesReference,
  type ResolvedMoveReference,
  type ResolvedReference,
} from "#vgclaw/lib/teams/advisor-tools/roster-patch-resolution.ts";

export const pointPatchSchema = z
  .object({
    hp: z.number().int().min(0).max(32).optional(),
    atk: z.number().int().min(0).max(32).optional(),
    def: z.number().int().min(0).max(32).optional(),
    spa: z.number().int().min(0).max(32).optional(),
    spd: z.number().int().min(0).max(32).optional(),
    spe: z.number().int().min(0).max(32).optional(),
  })
  .strict();
export const movePatchSchema = z
  .object({
    index: z.number().int().min(1).max(4),
    id: z.string().min(1).max(400).nullable(),
  })
  .strict();
const moveReferenceSchema = z.string().min(1).max(400).nullable();
export const movesPatchSchema = z.tuple([
  moveReferenceSchema,
  moveReferenceSchema,
  moveReferenceSchema,
  moveReferenceSchema,
]);
export const rosterPatchSchema = z
  .object({
    species: z.string().min(1).max(200).optional(),
    ability: z.string().min(1).max(400).nullable().optional(),
    move: movePatchSchema.optional(),
    moves: movesPatchSchema.optional(),
    item: z.string().min(1).max(400).nullable().optional(),
    nature: z.string().min(1).max(80).optional(),
    points: pointPatchSchema.optional(),
  })
  .strict()
  .superRefine((patch, context) => {
    if (patch.move !== undefined && patch.moves !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["moves"],
        message: "Use either patch.move or patch.moves, not both.",
      });
    }
  });
export type RosterPatch = z.infer<typeof rosterPatchSchema>;

export type SlotDiffEntry = {
  slot: number;
  field: string;
  before: unknown;
  after: unknown;
};
export type SlotPatchResult =
  | { status: "rejected"; reason: string; message: string; slot: number }
  | {
      status: "applied";
      slot: number;
      beforeSlot: RosterSlot;
      afterSlot: NonNullable<RosterSlot>;
      afterRoster: Roster;
      slotReset: boolean;
      speciesName: string;
      diff: SlotDiffEntry[];
      changes: string[];
    };

export async function proposeSlotPatch(
  context: { roster: Roster },
  input: { slot: number; patch: RosterPatch },
  resolver: ReferenceResolver,
): Promise<SlotPatchResult> {
  const before = cloneRoster(context.roster);
  const { slot, patch } = input;
  if (patch.move !== undefined && patch.moves !== undefined) {
    return rejectedPatch(slot, "invalid_input", "Use either patch.move or patch.moves, not both.");
  }
  if (Object.values(patch).every((value) => value === undefined)) {
    return rejectedPatch(
      slot,
      "invalid_input",
      "Patch is empty. Provide at least one focused field: species, move, moves, item, ability, nature, or points.",
    );
  }
  const beforeSlot = before[slot - 1] ?? null;
  if (beforeSlot === null && patch.species === undefined) {
    return rejectedPatch(
      slot,
      "slot_empty_requires_species",
      `Slot ${slot} is empty; include patch.species to populate it.`,
    );
  }

  const speciesResult = resolveSpeciesPatch(slot, beforeSlot, patch, resolver);
  if (!speciesResult.ok) {
    return speciesResult.result;
  }
  const { newSpeciesId, resolvedSpeciesName } = speciesResult.value;
  const isReplacement =
    beforeSlot !== null && patch.species !== undefined && newSpeciesId !== beforeSlot.id;
  const resetSlot = beforeSlot === null || isReplacement;

  const pointsResult = proposePoints(slot, beforeSlot, resetSlot, patch);
  if (!pointsResult.ok) {
    return pointsResult.result;
  }
  const proposedPoints = pointsResult.value;

  const referencesResult = await resolvePatchReferences(slot, patch, resolver);
  if (!referencesResult.ok) {
    return referencesResult.result;
  }
  const {
    resolvedAbility,
    resolvedItem,
    resolvedMove,
    resolvedMoves,
    newNature,
    resolvedNatureName,
  } = referencesResult.value;

  const afterSlot = buildPatchedSlot({
    beforeSlot,
    resetSlot,
    newSpeciesId,
    patch,
    proposedPoints,
    resolvedAbility,
    resolvedItem,
    resolvedMove,
    resolvedMoves,
    newNature,
  });
  const after = cloneRoster(before);
  after[slot - 1] = afterSlot;
  const afterClone = cloneRoster(after);
  const schemaRejection = validatePatchedRoster(slot, afterClone);
  if (schemaRejection !== null) {
    return schemaRejection;
  }

  const diff = buildSlotDiff(slot, beforeSlot, afterSlot);
  const beforeSpeciesName =
    beforeSlot === null ? null : speciesDisplayName(beforeSlot.id, resolver);
  const afterSpeciesName = resolvedSpeciesName ?? speciesDisplayName(afterSlot.id, resolver);
  const speciesChanged = beforeSlot?.id !== afterSlot.id;
  const changes = buildChangeSummaries({
    beforeSlot,
    afterSlot,
    patch,
    resetSlot,
    speciesChanged,
    beforeSpeciesName,
    afterSpeciesName,
    ...(resolvedAbility === undefined
      ? {}
      : { resolvedAbilityName: resolvedAbility.canonicalName }),
    ...(resolvedItem === undefined ? {} : { resolvedItemName: resolvedItem.canonicalName }),
    ...(resolvedMove === undefined
      ? {}
      : {
          resolvedMove: {
            index: resolvedMove.index,
            canonicalName: resolvedMove.canonicalName,
          },
        }),
    ...(resolvedMoves === undefined
      ? {}
      : { resolvedMoves: { canonicalNames: resolvedMoves.canonicalNames } }),
    resolvedNatureName: resolvedNatureName ?? natureDisplayName(afterSlot.nature, resolver),
    diff,
  });

  return {
    status: "applied",
    slot,
    beforeSlot: cloneSlot(beforeSlot),
    afterSlot: cloneSlot(afterSlot)!,
    afterRoster: afterClone,
    slotReset: resetSlot,
    speciesName: resolvedSpeciesName ?? beforeSlot?.id ?? afterSlot.id,
    diff,
    changes,
  };
}

export function cloneSlot(slot: RosterSlot): RosterSlot {
  if (slot === null) {
    return null;
  }
  return {
    id: slot.id,
    ability: slot.ability === null ? null : { id: slot.ability.id },
    moves: [
      slot.moves[0] === null ? null : { id: slot.moves[0].id },
      slot.moves[1] === null ? null : { id: slot.moves[1].id },
      slot.moves[2] === null ? null : { id: slot.moves[2].id },
      slot.moves[3] === null ? null : { id: slot.moves[3].id },
    ],
    item: slot.item === null ? null : { id: slot.item.id },
    nature: slot.nature,
    nickname: slot.nickname,
    ...(slot.notes === undefined ? {} : { notes: slot.notes }),
    gender: slot.gender,
    shiny: slot.shiny,
    hp: slot.hp,
    atk: slot.atk,
    def: slot.def,
    spa: slot.spa,
    spd: slot.spd,
    spe: slot.spe,
  };
}

export function cloneRoster(roster: Roster): Roster {
  return [
    cloneSlot(roster[0]),
    cloneSlot(roster[1]),
    cloneSlot(roster[2]),
    cloneSlot(roster[3]),
    cloneSlot(roster[4]),
    cloneSlot(roster[5]),
  ];
}

type PatchedSlotInput = {
  beforeSlot: RosterSlot;
  resetSlot: boolean;
  newSpeciesId: string;
  patch: RosterPatch;
  proposedPoints: Record<StatKey, number>;
  resolvedAbility: ResolvedReference | undefined;
  resolvedItem: ResolvedReference | undefined;
  resolvedMove: ResolvedMoveReference | undefined;
  resolvedMoves: ResolvedMovesReference | undefined;
  newNature: string | undefined;
};

function buildPatchedSlot(input: PatchedSlotInput): NonNullable<RosterSlot> {
  const {
    beforeSlot,
    resetSlot,
    newSpeciesId,
    patch,
    proposedPoints,
    resolvedAbility,
    resolvedItem,
    resolvedMove,
    resolvedMoves,
    newNature,
  } = input;
  const afterSlot: NonNullable<RosterSlot> = resetSlot
    ? defaultSlotWithSpecies(newSpeciesId)
    : cloneSlot(beforeSlot)!;
  if (!resetSlot && patch.species !== undefined) {
    afterSlot.id = newSpeciesId;
  }
  if (resolvedAbility !== undefined) {
    afterSlot.ability = resolvedAbility.value;
  }
  if (resolvedItem !== undefined) {
    afterSlot.item = resolvedItem.value;
  }
  if (newNature !== undefined) {
    afterSlot.nature = newNature;
  }
  if (resolvedMove !== undefined) {
    const moves: NonNullable<RosterSlot>["moves"] = [
      afterSlot.moves[0],
      afterSlot.moves[1],
      afterSlot.moves[2],
      afterSlot.moves[3],
    ];
    moves[resolvedMove.index - 1] = resolvedMove.value;
    afterSlot.moves = moves;
  }
  if (resolvedMoves !== undefined) {
    afterSlot.moves = [
      resolvedMoves.values[0] ?? null,
      resolvedMoves.values[1] ?? null,
      resolvedMoves.values[2] ?? null,
      resolvedMoves.values[3] ?? null,
    ];
  }
  afterSlot.hp = proposedPoints.hp;
  afterSlot.atk = proposedPoints.atk;
  afterSlot.def = proposedPoints.def;
  afterSlot.spa = proposedPoints.spa;
  afterSlot.spd = proposedPoints.spd;
  afterSlot.spe = proposedPoints.spe;
  return afterSlot;
}

function validatePatchedRoster(slot: number, afterClone: Roster): SlotPatchResult | null {
  const schemaResult = rosterSchema.safeParse(afterClone);
  if (schemaResult.success) {
    return null;
  }
  const isPointIssue = schemaResult.error.issues.some((issue) =>
    issue.message.includes("Stat points total"),
  );
  return rejectedPatch(
    slot,
    isPointIssue ? "invalid_point_budget" : "schema_invalid",
    isPointIssue
      ? `Proposed roster violates the stat-point budget: ${schemaResult.error.issues.map((issue) => issue.message).join("; ")}.`
      : `Proposed roster failed rosterSchema validation: ${schemaResult.error.issues.map((issue) => `${issue.path.join(".") || "roster"}: ${issue.message}`).join("; ")}.`,
  );
}

function defaultSlotWithSpecies(speciesId: string): NonNullable<RosterSlot> {
  return {
    id: speciesId,
    ability: null,
    moves: [null, null, null, null],
    item: null,
    nature: "hardy",
    nickname: "",
    gender: dex.species.get(speciesId).gender ?? null,
    shiny: false,
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
  };
}

function speciesDisplayName(id: string, resolver: ReferenceResolver): string {
  const species = resolver.resolveSpecies(id);
  return species.status === "ok" ? species.canonicalName : id;
}

function natureDisplayName(id: string, resolver: ReferenceResolver): string {
  const nature = resolver.resolveNature(id);
  return nature.status === "ok" ? nature.name : id;
}

function buildSlotDiff(
  slot: number,
  beforeSlot: RosterSlot,
  afterSlot: NonNullable<RosterSlot>,
): SlotDiffEntry[] {
  const diff: SlotDiffEntry[] = [];
  const pushDiff = (field: string, beforeValue: unknown, afterValue: unknown) => {
    if (beforeValue !== afterValue) {
      diff.push({ slot, field, before: beforeValue, after: afterValue });
    }
  };
  pushDiff("species", beforeSlot?.id ?? null, afterSlot.id);
  pushDiff("ability", beforeSlot?.ability?.id ?? null, afterSlot.ability?.id ?? null);
  pushDiff("item", beforeSlot?.item?.id ?? null, afterSlot.item?.id ?? null);
  for (let index = 0; index < 4; index += 1) {
    pushDiff(
      `moves[${index + 1}]`,
      beforeSlot?.moves[index]?.id ?? null,
      afterSlot.moves[index]?.id ?? null,
    );
  }
  pushDiff("nature", beforeSlot?.nature ?? null, afterSlot.nature);
  pushDiff("nickname", beforeSlot?.nickname ?? null, afterSlot.nickname);
  pushDiff("notes", beforeSlot?.notes ?? "", afterSlot.notes ?? "");
  pushDiff("gender", beforeSlot?.gender ?? null, afterSlot.gender);
  pushDiff("shiny", beforeSlot?.shiny ?? null, afterSlot.shiny);
  for (const key of statKeys) {
    pushDiff(`points.${key}`, beforeSlot?.[key] ?? 0, afterSlot[key]);
  }
  return diff;
}

type ChangeSummaryInput = {
  beforeSlot: RosterSlot;
  afterSlot: NonNullable<RosterSlot>;
  patch: RosterPatch;
  resetSlot: boolean;
  speciesChanged: boolean;
  beforeSpeciesName: string | null;
  afterSpeciesName: string;
  resolvedAbilityName?: string | null;
  resolvedItemName?: string | null;
  resolvedMove?: { index: number; canonicalName: string | null };
  resolvedMoves?: { canonicalNames: (string | null)[] };
  resolvedNatureName: string;
  diff: SlotDiffEntry[];
};

function buildChangeSummaries(input: ChangeSummaryInput): string[] {
  const changes: string[] = [];
  const changedFields = new Set(input.diff.map((entry) => entry.field));
  const push = (line: string) => changes.push(line.slice(0, 400));

  if (input.speciesChanged) {
    if (input.beforeSlot === null) {
      push(`Add ${input.afterSpeciesName}.`);
    } else if (input.resetSlot) {
      push(
        `Replace ${input.beforeSpeciesName ?? input.beforeSlot.id} with ${input.afterSpeciesName} and reset unpatched slot fields.`,
      );
    } else {
      push(`Set species to ${input.afterSpeciesName}.`);
    }
  }
  if (changedFields.has("ability") && (!input.resetSlot || input.patch.ability !== undefined)) {
    const name = input.resolvedAbilityName;
    push(name === undefined || name === null ? "Clear ability." : `Set ability to ${name}.`);
  }
  if (changedFields.has("item") && (!input.resetSlot || input.patch.item !== undefined)) {
    const name = input.resolvedItemName;
    push(name === undefined || name === null ? "Clear item." : `Set item to ${name}.`);
  }
  const patchTouchesMoves = input.patch.move !== undefined || input.patch.moves !== undefined;
  for (let index = 0; index < 4; index += 1) {
    if (!changedFields.has(`moves[${index + 1}]`)) {
      continue;
    }
    if (input.resetSlot && !patchTouchesMoves) {
      continue;
    }
    let name: string | null;
    if (input.resolvedMoves !== undefined) {
      name = input.resolvedMoves.canonicalNames[index] ?? null;
    } else if (input.resolvedMove !== undefined && input.resolvedMove.index === index + 1) {
      name = input.resolvedMove.canonicalName;
    } else {
      const move = input.afterSlot.moves[index];
      name = move === null ? null : move.id;
    }
    push(name === null ? `Clear Move ${index + 1}.` : `Set Move ${index + 1} to ${name}.`);
  }
  if (changedFields.has("nature") && (!input.resetSlot || input.patch.nature !== undefined)) {
    push(`Set nature to ${input.resolvedNatureName}.`);
  }
  if (input.resetSlot && changedFields.has("notes")) {
    push("Clear the replaced Pokémon's notes.");
  }
  if (input.patch.points !== undefined) {
    const changedStats = statKeys.filter((key) => changedFields.has(`points.${key}`));
    if (changedStats.length > 0) {
      push(
        `Set stat points: ${changedStats
          .map((key) => `${key} ${input.afterSlot[key]}`)
          .join(", ")}.`,
      );
    }
  }
  return changes;
}
