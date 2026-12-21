import { maxStatPoints, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { statKeys, type StatKey } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { type ReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import type { RosterPatch, SlotPatchResult } from "#vgclaw/lib/teams/advisor-tools/roster-patch.ts";

export type PatchResolution<T> = { ok: true; value: T } | { ok: false; result: SlotPatchResult };

export type ResolvedReference = { value: { id: string } | null; canonicalName: string | null };
export type ResolvedMoveReference = {
  index: number;
  value: { id: string } | null;
  canonicalName: string | null;
};
export type ResolvedMovesReference = {
  values: ({ id: string } | null)[];
  canonicalNames: (string | null)[];
};

export type ResolvedPatchReferences = {
  resolvedAbility: ResolvedReference | undefined;
  resolvedItem: ResolvedReference | undefined;
  resolvedMove: ResolvedMoveReference | undefined;
  resolvedMoves: ResolvedMovesReference | undefined;
  newNature: string | undefined;
  resolvedNatureName: string | undefined;
};

export function rejectedPatch(slot: number, reason: string, message: string): SlotPatchResult {
  return { status: "rejected", reason, message, slot };
}

export function resolveSpeciesPatch(
  slot: number,
  beforeSlot: RosterSlot,
  patch: RosterPatch,
  resolver: ReferenceResolver,
): PatchResolution<{ newSpeciesId: string; resolvedSpeciesName: string | null }> {
  let newSpeciesId = beforeSlot?.id ?? "";
  let resolvedSpeciesName: string | null = null;
  if (patch.species !== undefined) {
    const species = resolver.resolveSpecies(patch.species);
    if (species.status !== "ok") {
      return {
        ok: false,
        result: rejectedPatch(
          slot,
          species.status,
          species.status === "not_in_reference_snapshot"
            ? `Species "${species.canonicalName ?? patch.species}" is not in the package reference dataset; reference absence is not a universal current-game illegality ruling.`
            : `Species reference "${patch.species}" is unknown (${species.reason}).`,
        ),
      };
    }
    if (species.isMegaForm) {
      return {
        ok: false,
        result: rejectedPatch(
          slot,
          "invalid_input",
          `Species reference "${patch.species}" resolves to Mega form "${species.megaName ?? species.canonicalName}"; use the base species and set the matching Mega Stone item instead.`,
        ),
      };
    }
    newSpeciesId = species.dexId;
    resolvedSpeciesName = species.canonicalName;
  }
  return { ok: true, value: { newSpeciesId, resolvedSpeciesName } };
}

export function proposePoints(
  slot: number,
  beforeSlot: RosterSlot,
  resetSlot: boolean,
  patch: RosterPatch,
): PatchResolution<Record<StatKey, number>> {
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
    return {
      ok: false,
      result: rejectedPatch(
        slot,
        "invalid_point_budget",
        rangeInvalid
          ? "Each stat point value must be an integer from 0 to 32."
          : `Stat points total ${pointTotal} exceeds the ${maxStatPoints}-point budget.`,
      ),
    };
  }
  return { ok: true, value: proposedPoints };
}

async function resolveAbilityPatch(
  slot: number,
  abilityInput: string,
  resolver: ReferenceResolver,
): Promise<PatchResolution<ResolvedReference>> {
  const ability = await resolver.resolveAbility(abilityInput, { canonicalEditorId: true });
  if (ability.status !== "ok") {
    return {
      ok: false,
      result: rejectedPatch(
        slot,
        ability.status,
        `Ability reference "${abilityInput}" could not be resolved to a package reference entry and editor identifier (${ability.reason}).`,
      ),
    };
  }
  return {
    ok: true,
    value: { value: { id: ability.editorId }, canonicalName: ability.canonicalName },
  };
}

async function resolveItemPatch(
  slot: number,
  itemInput: string,
  resolver: ReferenceResolver,
): Promise<PatchResolution<ResolvedReference>> {
  const item = await resolver.resolveItem(itemInput, { canonicalEditorId: true });
  if (item.status !== "ok") {
    return {
      ok: false,
      result: rejectedPatch(
        slot,
        item.status,
        `Item reference "${itemInput}" could not be resolved to a package reference entry and editor identifier (${item.reason}).`,
      ),
    };
  }
  return { ok: true, value: { value: { id: item.editorId }, canonicalName: item.canonicalName } };
}

async function resolveMovePatch(
  slot: number,
  moveId: string,
  moveIndex: number,
  resolver: ReferenceResolver,
): Promise<PatchResolution<ResolvedMoveReference>> {
  const move = await resolver.resolveMove(moveId, { canonicalEditorId: true });
  if (move.status !== "ok") {
    return {
      ok: false,
      result: rejectedPatch(
        slot,
        move.status,
        `Move reference "${moveId}" could not be resolved to a package reference entry and editor identifier (${move.reason}).`,
      ),
    };
  }
  return {
    ok: true,
    value: {
      index: moveIndex,
      value: { id: move.editorId },
      canonicalName: move.canonicalName,
    },
  };
}

async function resolveMovesPatch(
  slot: number,
  movesPatch: NonNullable<RosterPatch["moves"]>,
  resolver: ReferenceResolver,
): Promise<PatchResolution<ResolvedMovesReference>> {
  const moveResults = await Promise.all(
    movesPatch.map(async (reference, moveIndex) => {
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
      return {
        ok: false,
        result: rejectedPatch(
          slot,
          moveResult.status,
          `Move reference for move slot ${moveResult.index} "${moveResult.reference}" could not be resolved to a package reference entry and editor identifier (${moveResult.reason}).`,
        ),
      };
    }
    values.push(moveResult.value);
    canonicalNames.push(moveResult.canonicalName);
  }
  return { ok: true, value: { values, canonicalNames } };
}

function resolveNaturePatch(
  slot: number,
  patch: RosterPatch,
  resolver: ReferenceResolver,
): PatchResolution<{ newNature: string | undefined; resolvedNatureName: string | undefined }> {
  if (patch.nature === undefined) {
    return { ok: true, value: { newNature: undefined, resolvedNatureName: undefined } };
  }
  const nature = resolver.resolveNature(patch.nature);
  if (nature.status !== "ok") {
    return {
      ok: false,
      result: rejectedPatch(
        slot,
        "unknown_reference",
        `Nature reference "${patch.nature}" is not recognized by local Dex (${nature.reason}).`,
      ),
    };
  }
  return { ok: true, value: { newNature: nature.id, resolvedNatureName: nature.name } };
}

export async function resolvePatchReferences(
  slot: number,
  patch: RosterPatch,
  resolver: ReferenceResolver,
): Promise<PatchResolution<ResolvedPatchReferences>> {
  let resolvedAbility: ResolvedReference | undefined;
  if (patch.ability !== undefined) {
    if (patch.ability === null) {
      resolvedAbility = { value: null, canonicalName: null };
    } else {
      const abilityResult = await resolveAbilityPatch(slot, patch.ability, resolver);
      if (!abilityResult.ok) {
        return abilityResult;
      }
      resolvedAbility = abilityResult.value;
    }
  }
  let resolvedItem: ResolvedReference | undefined;
  if (patch.item !== undefined) {
    if (patch.item === null) {
      resolvedItem = { value: null, canonicalName: null };
    } else {
      const itemResult = await resolveItemPatch(slot, patch.item, resolver);
      if (!itemResult.ok) {
        return itemResult;
      }
      resolvedItem = itemResult.value;
    }
  }
  let resolvedMove: ResolvedMoveReference | undefined;
  if (patch.move !== undefined) {
    const movePatch = patch.move;
    if (movePatch.id === null) {
      resolvedMove = { index: movePatch.index, value: null, canonicalName: null };
    } else {
      const moveResult = await resolveMovePatch(slot, movePatch.id, movePatch.index, resolver);
      if (!moveResult.ok) {
        return moveResult;
      }
      resolvedMove = moveResult.value;
    }
  }
  let resolvedMoves: ResolvedMovesReference | undefined;
  if (patch.moves !== undefined) {
    const movesResult = await resolveMovesPatch(slot, patch.moves, resolver);
    if (!movesResult.ok) {
      return movesResult;
    }
    resolvedMoves = movesResult.value;
  }
  const natureResult = resolveNaturePatch(slot, patch, resolver);
  if (!natureResult.ok) {
    return natureResult;
  }
  const { newNature, resolvedNatureName } = natureResult.value;
  return {
    ok: true,
    value: {
      resolvedAbility,
      resolvedItem,
      resolvedMove,
      resolvedMoves,
      newNature,
      resolvedNatureName,
    },
  };
}
