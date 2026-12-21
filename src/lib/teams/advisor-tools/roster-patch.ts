import {
  maxStatPoints,
  rosterSchema,
  type Roster,
  type RosterSlot,
} from "#vgclaw/lib/teams/roster.ts";
import { z } from "zod";
import { statKeys, type StatKey } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { dex, type ReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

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
  const { slot } = input;
  const { patch } = input;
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

  let newSpeciesId = beforeSlot?.id ?? "";
  let resolvedSpeciesName: string | null = null;
  if (patch.species !== undefined) {
    const species = resolver.resolveSpecies(patch.species);
    if (species.status !== "ok") {
      return rejectedPatch(
        slot,
        species.status,
        species.status === "not_in_reference_snapshot"
          ? `Species "${species.canonicalName ?? patch.species}" is not in the package reference dataset; reference absence is not a universal current-game illegality ruling.`
          : `Species reference "${patch.species}" is unknown (${species.reason}).`,
      );
    }
    if (species.isMegaForm) {
      return rejectedPatch(
        slot,
        "invalid_input",
        `Species reference "${patch.species}" resolves to Mega form "${species.megaName ?? species.canonicalName}"; use the base species and set the matching Mega Stone item instead.`,
      );
    }
    newSpeciesId = species.dexId;
    resolvedSpeciesName = species.canonicalName;
  }
  const isReplacement =
    beforeSlot !== null && patch.species !== undefined && newSpeciesId !== beforeSlot.id;
  const resetSlot = beforeSlot === null || isReplacement;

  const basePoints: Record<StatKey, number> = resetSlot
    ? { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
    : {
        hp: beforeSlot!.hp,
        atk: beforeSlot!.atk,
        def: beforeSlot!.def,
        spa: beforeSlot!.spa,
        spd: beforeSlot!.spd,
        spe: beforeSlot!.spe,
      };
  const proposedPoints: Record<StatKey, number> = { ...basePoints };
  if (patch.points !== undefined) {
    for (const key of statKeys) {
      const value = patch.points[key];
      if (value !== undefined) {
        proposedPoints[key] = value;
      }
    }
  }
  let rangeInvalid = false;
  for (const key of statKeys) {
    const value = proposedPoints[key];
    if (!Number.isInteger(value) || value < 0 || value > 32) {
      rangeInvalid = true;
    }
  }
  const pointTotal = statKeys.reduce((total, key) => total + proposedPoints[key], 0);
  if (rangeInvalid || pointTotal > maxStatPoints) {
    return rejectedPatch(
      slot,
      "invalid_point_budget",
      rangeInvalid
        ? "Each stat point value must be an integer from 0 to 32."
        : `Stat points total ${pointTotal} exceeds the ${maxStatPoints}-point budget.`,
    );
  }

  let resolvedAbility: { value: { id: string } | null; canonicalName: string | null } | undefined;
  if (patch.ability !== undefined) {
    if (patch.ability === null) {
      resolvedAbility = { value: null, canonicalName: null };
    } else {
      const ability = await resolver.resolveAbility(patch.ability, { canonicalEditorId: true });
      if (ability.status !== "ok") {
        return rejectedPatch(
          slot,
          ability.status,
          `Ability reference "${patch.ability}" could not be resolved to a package reference entry and editor identifier (${ability.reason}).`,
        );
      }
      resolvedAbility = { value: { id: ability.editorId }, canonicalName: ability.canonicalName };
    }
  }
  let resolvedItem: { value: { id: string } | null; canonicalName: string | null } | undefined;
  if (patch.item !== undefined) {
    if (patch.item === null) {
      resolvedItem = { value: null, canonicalName: null };
    } else {
      const item = await resolver.resolveItem(patch.item, { canonicalEditorId: true });
      if (item.status !== "ok") {
        return rejectedPatch(
          slot,
          item.status,
          `Item reference "${patch.item}" could not be resolved to a package reference entry and editor identifier (${item.reason}).`,
        );
      }
      resolvedItem = { value: { id: item.editorId }, canonicalName: item.canonicalName };
    }
  }
  let resolvedMove:
    | { index: number; value: { id: string } | null; canonicalName: string | null }
    | undefined;
  if (patch.move !== undefined) {
    if (patch.move.id === null) {
      resolvedMove = { index: patch.move.index, value: null, canonicalName: null };
    } else {
      const move = await resolver.resolveMove(patch.move.id, { canonicalEditorId: true });
      if (move.status !== "ok") {
        return rejectedPatch(
          slot,
          move.status,
          `Move reference "${patch.move.id}" could not be resolved to a package reference entry and editor identifier (${move.reason}).`,
        );
      }
      resolvedMove = {
        index: patch.move.index,
        value: { id: move.editorId },
        canonicalName: move.canonicalName,
      };
    }
  }
  let resolvedMoves:
    | { values: ({ id: string } | null)[]; canonicalNames: (string | null)[] }
    | undefined;
  if (patch.moves !== undefined) {
    const moveResults = await Promise.all(
      patch.moves.map(async (reference, moveIndex) => {
        if (reference === null) {
          return {
            ok: true as const,
            value: null,
            canonicalName: null,
          };
        }
        const move = await resolver.resolveMove(reference, { canonicalEditorId: true });
        if (move.status !== "ok") {
          return {
            ok: false as const,
            index: moveIndex + 1,
            reference,
            status: move.status,
            reason: move.reason,
          };
        }
        return {
          ok: true as const,
          value: { id: move.editorId },
          canonicalName: move.canonicalName,
        };
      }),
    );
    const values: ({ id: string } | null)[] = [];
    const canonicalNames: (string | null)[] = [];
    for (const moveResult of moveResults) {
      if (!moveResult.ok) {
        return rejectedPatch(
          slot,
          moveResult.status,
          `Move reference for move slot ${moveResult.index} "${moveResult.reference}" could not be resolved to a package reference entry and editor identifier (${moveResult.reason}).`,
        );
      }
      values.push(moveResult.value);
      canonicalNames.push(moveResult.canonicalName);
    }
    resolvedMoves = { values, canonicalNames };
  }
  let newNature: string | undefined;
  let resolvedNatureName: string | undefined;
  if (patch.nature !== undefined) {
    const nature = resolver.resolveNature(patch.nature);
    if (nature.status !== "ok") {
      return rejectedPatch(
        slot,
        "unknown_reference",
        `Nature reference "${patch.nature}" is not recognized by local Dex (${nature.reason}).`,
      );
    }
    newNature = nature.id;
    resolvedNatureName = nature.name;
  }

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

  const after = cloneRoster(before);
  after[slot - 1] = afterSlot;
  const afterClone = cloneRoster(after);
  const schemaResult = rosterSchema.safeParse(afterClone);
  if (!schemaResult.success) {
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

function rejectedPatch(slot: number, reason: string, message: string): SlotPatchResult {
  return { status: "rejected", reason, message, slot };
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
