import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import { maxStatPoints, type Roster } from "#vgclaw/lib/teams/roster.ts";
import { z } from "zod";
import { createResultMeta, typeNames } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { checkTeamLegality } from "#vgclaw/lib/teams/advisor-tools/legality.ts";
import {
  getSharedReferenceResolver,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  cloneRoster,
  cloneSlot,
  proposeSlotPatch,
  rosterPatchSchema,
} from "#vgclaw/lib/teams/advisor-tools/roster-patch.ts";
import { inspectRoster } from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";
import {
  describeAbilityImmunity,
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupOffensive,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

export const previewTeamChangeInputSchema = z.strictObject({
  slot: z.number().int().min(1).max(6),
  patch: rosterPatchSchema,
});
export type PreviewTeamChangeInput = z.infer<typeof previewTeamChangeInputSchema>;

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
  const abilityImmunities: { slot: number; ability: string; immuneTypes: string[] }[] = [];
  for (const slot of inspection.slots) {
    if (slot.empty) {
      continue;
    }
    const types = slot.species?.status === "ok" ? slot.species.entry.types : [];
    if (types.length > 0) {
      const { byType } = getDefensiveMultipliers(types);
      for (const attacking of typeNames) {
        if ((byType[attacking] ?? 1) > 1) {
          weaknessCounts[attacking] = (weaknessCounts[attacking] ?? 0) + 1;
        }
      }
    }
    for (const move of slot.moves) {
      if (move.status === "resolved" && move.entry && move.entry.category !== "Status") {
        moveTypes.add(move.entry.type);
      }
    }
    if (slot.ability?.status === "resolved" && slot.ability.canonicalName) {
      const immunity = describeAbilityImmunity(slot.ability.canonicalName);
      if (immunity.immuneTypes.length > 0) {
        abilityImmunities.push({
          slot: slot.slot,
          ability: immunity.ability,
          immuneTypes: immunity.immuneTypes,
        });
      }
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
  const beforeSuperEffective = new Set(before.superEffectiveTypes);
  const afterSuperEffective = new Set(after.superEffectiveTypes);
  return {
    defensiveWeaknessDelta: weaknessDelta,
    weaknessCountsBefore: before.weaknessCounts,
    weaknessCountsAfter: after.weaknessCounts,
    offensiveCoverageDelta: {
      moveTypesBefore: before.damagingMoveTypes,
      moveTypesAfter: after.damagingMoveTypes,
      addedSuperEffectiveTypes: after.superEffectiveTypes.filter(
        (type) => !beforeSuperEffective.has(type),
      ),
      removedSuperEffectiveTypes: before.superEffectiveTypes.filter(
        (type) => !afterSuperEffective.has(type),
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
    ...(options.resolutionTimeoutMs === undefined
      ? {}
      : { timeoutMs: options.resolutionTimeoutMs }),
    ...(options.resolutionDeadlineMs === undefined
      ? {}
      : { timeoutMs: options.resolutionDeadlineMs }),
    ...(options.maxConcurrentResolutions === undefined
      ? {}
      : { maxConcurrent: options.maxConcurrentResolutions }),
    ...(options.resolutionConcurrency === undefined
      ? {}
      : { maxConcurrent: options.resolutionConcurrency }),
    ...(options.resolutionNow === undefined ? {} : { now: options.resolutionNow }),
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
  const proposed = await proposeSlotPatch(
    { roster: before },
    { slot: input.slot, patch: input.patch },
    resolver,
  );
  if (proposed.status === "rejected") {
    return reject(meta, before, proposed.reason, proposed.message, proposed.slot);
  }
  const {
    slot,
    speciesName,
    slotReset,
    beforeSlot,
    afterSlot,
    afterRoster: afterClone,
    diff,
  } = proposed;

  // react-doctor-disable-next-line react-doctor/async-parallel -- legality, before, and after inspections share one bounded resolver deadline budget; running them sequentially keeps priority deterministic and avoids enqueuing later references while legality is still resolving
  const legality = await checkTeamLegality(
    { roster: afterClone, battleFormat: context.battleFormat },
    { resolver },
  );
  const beforeInspection = await inspectRoster(before, resolver);
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await -- afterClone references are already memoized by the legality inspection on the shared bounded resolver; awaiting it after beforeInspection preserves the sequential deadline-budget order
  const afterInspection = await inspectRoster(afterClone, resolver);
  return {
    status: "preview",
    readOnly: true,
    persisted: false,
    slot,
    speciesName,
    slotReset,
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
