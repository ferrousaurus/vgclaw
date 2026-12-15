import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import {
  maxStatPoints,
  rosterSchema,
  type Roster,
  type RosterSlot,
} from "#vgclaw/lib/teams/roster.ts";
import { z } from "zod";
import {
  createResultMeta,
  statKeys,
  typeNames,
  type StatKey,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { checkTeamLegality } from "#vgclaw/lib/teams/advisor-tools/legality.ts";
import {
  dex,
  getSharedReferenceResolver,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import { inspectRoster } from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";
import {
  describeAbilityImmunity,
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupOffensive,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

const pointPatchSchema = z
  .object({
    hp: z.number().int().min(0).max(32).optional(),
    atk: z.number().int().min(0).max(32).optional(),
    def: z.number().int().min(0).max(32).optional(),
    spa: z.number().int().min(0).max(32).optional(),
    spd: z.number().int().min(0).max(32).optional(),
    spe: z.number().int().min(0).max(32).optional(),
  })
  .strict();
const movePatchSchema = z
  .object({
    index: z.number().int().min(1).max(4),
    id: z.string().min(1).max(400).nullable(),
  })
  .strict();
export const previewTeamChangeInputSchema = z
  .object({
    slot: z.number().int().min(1).max(6),
    patch: z
      .object({
        species: z.string().min(1).max(200).optional(),
        ability: z.string().min(1).max(400).nullable().optional(),
        move: movePatchSchema.optional(),
        item: z.string().min(1).max(400).nullable().optional(),
        nature: z.string().min(1).max(80).optional(),
        points: pointPatchSchema.optional(),
      })
      .strict(),
  })
  .strict();
export type PreviewTeamChangeInput = z.infer<typeof previewTeamChangeInputSchema>;

function cloneSlot(slot: RosterSlot): RosterSlot {
  if (slot === null) return null;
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
function cloneRoster(roster: Roster): Roster {
  return [
    cloneSlot(roster[0]),
    cloneSlot(roster[1]),
    cloneSlot(roster[2]),
    cloneSlot(roster[3]),
    cloneSlot(roster[4]),
    cloneSlot(roster[5]),
  ];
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
function reject(
  meta: ReturnType<typeof createResultMeta>,
  before: Roster,
  reason: string,
  message: string,
  slot: number,
) {
  return {
    status: "rejected",
    reason,
    message,
    slot,
    readOnly: true,
    persisted: false,
    before,
    after: null,
    diff: [],
    meta,
  };
}
function coverageSnapshot(inspection: Awaited<ReturnType<typeof inspectRoster>>) {
  const weaknessCounts: Record<string, number> = Object.fromEntries(
    typeNames.map((type) => [type, 0]),
  );
  const moveTypes = new Set<string>();
  const abilityImmunities: Array<{ slot: number; ability: string; immuneTypes: string[] }> = [];
  for (const slot of inspection.slots) {
    if (slot.empty) continue;
    const types = slot.species?.status === "ok" ? slot.species.entry.types : [];
    if (types.length > 0) {
      const { byType } = getDefensiveMultipliers(types);
      for (const attacking of typeNames)
        if ((byType[attacking] ?? 1) > 1)
          weaknessCounts[attacking] = (weaknessCounts[attacking] ?? 0) + 1;
    }
    for (const move of slot.moves) {
      if (move.status === "resolved" && move.entry && move.entry.category !== "Status")
        moveTypes.add(move.entry.type);
    }
    if (slot.ability?.status === "resolved" && slot.ability.canonicalName) {
      const immunity = describeAbilityImmunity(slot.ability.canonicalName);
      if (immunity.immuneTypes.length > 0)
        abilityImmunities.push({
          slot: slot.slot,
          ability: immunity.ability,
          immuneTypes: immunity.immuneTypes,
        });
    }
  }
  if (moveTypes.size === 0) {
    return {
      weaknessCounts,
      damagingMoveTypes: [],
      superEffectiveTypes: [],
      resistedTypes: [],
      immuneTypes: [],
      neutralOrWorseTypes: [],
      abilityImmunities,
      coverageStatus: "unknown_no_resolved_damaging_moves",
    };
  }
  const raw = getOffensiveMultipliers([...moveTypes]);
  const groups = groupOffensive(raw.byType);
  return {
    weaknessCounts,
    damagingMoveTypes: [...moveTypes],
    superEffectiveTypes: groups.superEffective,
    resistedTypes: groups.resisted,
    immuneTypes: groups.immune,
    neutralOrWorseTypes: [...groups.neutral, ...groups.resisted, ...groups.immune],
    abilityImmunities,
    coverageStatus: "computed_from_confirmed_damaging_moves",
  };
}
function buildCoverageImpact(
  beforeInspection: Awaited<ReturnType<typeof inspectRoster>>,
  afterInspection: Awaited<ReturnType<typeof inspectRoster>>,
) {
  const before = coverageSnapshot(beforeInspection);
  const after = coverageSnapshot(afterInspection);
  const weaknessDelta = typeNames
    .map((type) => ({
      type,
      before: before.weaknessCounts[type] ?? 0,
      after: after.weaknessCounts[type] ?? 0,
      delta: (after.weaknessCounts[type] ?? 0) - (before.weaknessCounts[type] ?? 0),
    }))
    .filter((entry) => entry.delta !== 0);
  return {
    defensiveWeaknessDelta: weaknessDelta,
    weaknessCountsBefore: before.weaknessCounts,
    weaknessCountsAfter: after.weaknessCounts,
    offensiveCoverageDelta: {
      moveTypesBefore: before.damagingMoveTypes,
      moveTypesAfter: after.damagingMoveTypes,
      addedSuperEffectiveTypes: after.superEffectiveTypes.filter(
        (type) => !before.superEffectiveTypes.includes(type),
      ),
      removedSuperEffectiveTypes: before.superEffectiveTypes.filter(
        (type) => !after.superEffectiveTypes.includes(type),
      ),
      neutralOrWorseBefore: before.neutralOrWorseTypes,
      neutralOrWorseAfter: after.neutralOrWorseTypes,
      coverageStatusBefore: before.coverageStatus,
      coverageStatusAfter: after.coverageStatus,
    },
    abilityImmunitiesBefore: before.abilityImmunities,
    abilityImmunitiesAfter: after.abilityImmunities,
    note: "Coverage impact is computed from the type chart and the types of confirmed damaging moves; it is not a battle simulation or computed damage. Ability immunities are listed separately with caveats.",
  };
}

export async function previewTeamChange(
  context: { roster: Roster; battleFormat: BattleFormat },
  rawInput: unknown,
  options: {
    resolver?: ReferenceResolver;
    resolutionTimeoutMs?: number;
    resolutionDeadlineMs?: number;
    maxConcurrentResolutions?: number;
    resolutionConcurrency?: number;
    resolutionNow?: () => number;
  } = {},
): Promise<Record<string, unknown>> {
  const budget: ResolutionBudgetOptions = {
    ...(options.resolutionTimeoutMs !== undefined
      ? { timeoutMs: options.resolutionTimeoutMs }
      : {}),
    ...(options.resolutionDeadlineMs !== undefined
      ? { timeoutMs: options.resolutionDeadlineMs }
      : {}),
    ...(options.maxConcurrentResolutions !== undefined
      ? { maxConcurrent: options.maxConcurrentResolutions }
      : {}),
    ...(options.resolutionConcurrency !== undefined
      ? { maxConcurrent: options.resolutionConcurrency }
      : {}),
    ...(options.resolutionNow !== undefined ? { now: options.resolutionNow } : {}),
  };
  const resolver = ensureBoundedReferenceResolver(
    options.resolver ?? getSharedReferenceResolver(),
    budget,
  );
  const meta = createResultMeta(
    [
      "Preview is readOnly; it validates a proposed roster with rosterSchema and checkTeamLegality and never persists or applies changes.",
      "Replacing a populated slot with a different species resets the slot like the editor: hardy nature, zero points, empty moves/ability/item, empty nickname, non-shiny, and Dex-fixed gender.",
      "Editor identifiers are resolved to named VGClaw roster IDs; PokeAPI URLs remain lookup metadata only.",
    ],
    [
      "No changes are written to the team editor or database; the user must apply accepted changes in the editor.",
      "Coverage impact is a type-chart comparison, not a damage calculation.",
      "Package reference legality does not establish current regulation legality; see legality.meta.rulesetScope.",
    ],
  );
  const before = cloneRoster(context.roster);
  const parsed = previewTeamChangeInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    const pointIssue = parsed.error.issues.some(
      (issue) =>
        issue.path[0] === "patch" &&
        issue.path[1] === "points" &&
        issue.code !== "unrecognized_keys",
    );
    const slot =
      typeof (rawInput as { slot?: unknown } | null)?.slot === "number"
        ? (rawInput as { slot: number }).slot
        : 0;
    return reject(
      meta,
      before,
      pointIssue ? "invalid_point_budget" : "invalid_input",
      pointIssue
        ? `Stat points must be integers from 0 to 32 per stat, with at most ${maxStatPoints} total; unknown point fields are rejected.`
        : `Input does not match the strict preview schema: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; ")}. Unknown input fields are rejected.`,
      slot,
    );
  }
  const input = parsed.data;
  const patch = input.patch;
  if (Object.values(patch).every((value) => value === undefined)) {
    return reject(
      meta,
      before,
      "invalid_input",
      "Patch is empty. Provide at least one focused field: species, move, item, ability, nature, or points.",
      input.slot,
    );
  }
  const beforeSlot = before[input.slot - 1] ?? null;
  if (beforeSlot === null && patch.species === undefined) {
    return reject(
      meta,
      before,
      "slot_empty_requires_species",
      `Slot ${input.slot} is empty; include patch.species to populate it.`,
      input.slot,
    );
  }

  let newSpeciesId = beforeSlot?.id ?? "";
  let resolvedSpeciesName: string | null = null;
  if (patch.species !== undefined) {
    const species = resolver.resolveSpecies(patch.species);
    if (species.status !== "ok") {
      return reject(
        meta,
        before,
        species.status,
        species.status === "not_in_reference_snapshot"
          ? `Species "${species.canonicalName ?? patch.species}" is not in the package reference dataset; reference absence is not a universal current-game illegality ruling.`
          : `Species reference "${patch.species}" is unknown (${species.reason}).`,
        input.slot,
      );
    }
    if (species.isMegaForm) {
      return reject(
        meta,
        before,
        "invalid_input",
        `Species reference "${patch.species}" resolves to Mega form "${species.megaName ?? species.canonicalName}"; use the base species and set the matching Mega Stone item instead.`,
        input.slot,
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
      if (value !== undefined) proposedPoints[key] = value;
    }
  }
  let rangeInvalid = false;
  for (const key of statKeys) {
    const value = proposedPoints[key];
    if (!Number.isInteger(value) || value < 0 || value > 32) rangeInvalid = true;
  }
  const pointTotal = statKeys.reduce((total, key) => total + proposedPoints[key], 0);
  if (rangeInvalid || pointTotal > maxStatPoints) {
    return reject(
      meta,
      before,
      "invalid_point_budget",
      rangeInvalid
        ? "Each stat point value must be an integer from 0 to 32."
        : `Stat points total ${pointTotal} exceeds the ${maxStatPoints}-point budget.`,
      input.slot,
    );
  }

  let newAbility: { id: string } | null | undefined;
  if (patch.ability !== undefined) {
    if (patch.ability === null) newAbility = null;
    else {
      const ability = await resolver.resolveAbility(patch.ability, { canonicalEditorId: true });
      if (ability.status !== "ok") {
        return reject(
          meta,
          before,
          ability.status,
          `Ability reference "${patch.ability}" could not be resolved to a package reference entry and editor identifier (${ability.reason}).`,
          input.slot,
        );
      }
      newAbility = { id: ability.editorId };
    }
  }
  let newItem: { id: string } | null | undefined;
  if (patch.item !== undefined) {
    if (patch.item === null) newItem = null;
    else {
      const item = await resolver.resolveItem(patch.item, { canonicalEditorId: true });
      if (item.status !== "ok") {
        return reject(
          meta,
          before,
          item.status,
          `Item reference "${patch.item}" could not be resolved to a package reference entry and editor identifier (${item.reason}).`,
          input.slot,
        );
      }
      newItem = { id: item.editorId };
    }
  }
  let newMove: { index: number; value: { id: string } | null } | undefined;
  if (patch.move !== undefined) {
    if (patch.move.id === null) newMove = { index: patch.move.index, value: null };
    else {
      const move = await resolver.resolveMove(patch.move.id, { canonicalEditorId: true });
      if (move.status !== "ok") {
        return reject(
          meta,
          before,
          move.status,
          `Move reference "${patch.move.id}" could not be resolved to a package reference entry and editor identifier (${move.reason}).`,
          input.slot,
        );
      }
      newMove = { index: patch.move.index, value: { id: move.editorId } };
    }
  }
  let newNature: string | undefined;
  if (patch.nature !== undefined) {
    const nature = resolver.resolveNature(patch.nature);
    if (nature.status !== "ok") {
      return reject(
        meta,
        before,
        "unknown_reference",
        `Nature reference "${patch.nature}" is not recognized by local Dex (${nature.reason}).`,
        input.slot,
      );
    }
    newNature = nature.id;
  }

  const afterSlot: NonNullable<RosterSlot> = resetSlot
    ? defaultSlotWithSpecies(newSpeciesId)
    : cloneSlot(beforeSlot)!;
  if (!resetSlot && patch.species !== undefined) afterSlot.id = newSpeciesId;
  if (newAbility !== undefined) afterSlot.ability = newAbility;
  if (newItem !== undefined) afterSlot.item = newItem;
  if (newNature !== undefined) afterSlot.nature = newNature;
  if (newMove !== undefined) {
    const moves: NonNullable<RosterSlot>["moves"] = [
      afterSlot.moves[0],
      afterSlot.moves[1],
      afterSlot.moves[2],
      afterSlot.moves[3],
    ];
    moves[newMove.index - 1] = newMove.value;
    afterSlot.moves = moves;
  }
  afterSlot.hp = proposedPoints.hp;
  afterSlot.atk = proposedPoints.atk;
  afterSlot.def = proposedPoints.def;
  afterSlot.spa = proposedPoints.spa;
  afterSlot.spd = proposedPoints.spd;
  afterSlot.spe = proposedPoints.spe;

  const after = cloneRoster(before);
  after[input.slot - 1] = afterSlot;
  const afterClone = cloneRoster(after);
  const schemaResult = rosterSchema.safeParse(afterClone);
  if (!schemaResult.success) {
    const isPointIssue = schemaResult.error.issues.some((issue) =>
      issue.message.includes("Stat points total"),
    );
    return reject(
      meta,
      before,
      isPointIssue ? "invalid_point_budget" : "schema_invalid",
      isPointIssue
        ? `Proposed roster violates the stat-point budget: ${schemaResult.error.issues.map((issue) => issue.message).join("; ")}.`
        : `Proposed roster failed rosterSchema validation: ${schemaResult.error.issues.map((issue) => `${issue.path.join(".") || "roster"}: ${issue.message}`).join("; ")}.`,
      input.slot,
    );
  }

  const diff: Array<{ slot: number; field: string; before: unknown; after: unknown }> = [];
  const pushDiff = (field: string, beforeValue: unknown, afterValue: unknown) => {
    if (beforeValue !== afterValue)
      diff.push({ slot: input.slot, field, before: beforeValue, after: afterValue });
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
  pushDiff("gender", beforeSlot?.gender ?? null, afterSlot.gender);
  pushDiff("shiny", beforeSlot?.shiny ?? null, afterSlot.shiny);
  for (const key of statKeys) {
    pushDiff(`points.${key}`, beforeSlot?.[key] ?? 0, afterSlot[key]);
  }

  const legality = await checkTeamLegality(
    { roster: afterClone, battleFormat: context.battleFormat },
    { resolver },
  );
  const beforeInspection = await inspectRoster(before, resolver);
  const afterInspection = await inspectRoster(afterClone, resolver);
  return {
    status: "preview",
    readOnly: true,
    persisted: false,
    slot: input.slot,
    speciesName: resolvedSpeciesName ?? beforeSlot?.id ?? afterSlot.id,
    slotReset: resetSlot,
    before,
    after: afterClone,
    slotBefore: cloneSlot(beforeSlot),
    slotAfter: cloneSlot(afterSlot),
    diff,
    proposedChangeCount: diff.length,
    legality: {
      teamStatus: legality.teamStatus,
      complete: legality.complete,
      partial: legality.partial,
      summary: legality.summary,
      issues: legality.issues,
      slots: legality.slots,
      regulationCheck: legality.regulationCheck,
      currentRegulationValidity: legality.currentRegulationValidity,
      meta: legality.meta,
    },
    coverageImpact: buildCoverageImpact(beforeInspection, afterInspection),
    note:
      diff.length === 0
        ? "The patch produced no field-level changes to the slot."
        : "Read-only preview only; no changes were persisted or applied. Apply accepted edits in the team editor.",
    meta,
  };
}
