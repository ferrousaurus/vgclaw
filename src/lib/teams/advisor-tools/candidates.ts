import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import {
  createResultMeta,
  normalizeRegulationTag,
  pokemonByKey,
  snapshotRegulations,
  typeNames,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getSharedReferenceResolver,
  lookupDexSpecies,
  normalizedBaseSpeciesKey,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  inspectRoster,
  type RosterInspection,
} from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";
import { matchRoleRequest } from "#vgclaw/lib/teams/advisor-tools/roles.ts";
import {
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupOffensive,
  isKnownType,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";
import {
  scoreCandidatePool,
  type Candidate,
  type CandidateScoringContext,
} from "#vgclaw/lib/teams/advisor-tools/candidates-scoring.ts";

export type FindSlotCandidatesInput = {
  slot: number;
  role?: string;
  types?: string[];
  gap?: string;
  regulation?: string;
  limit?: number;
};

type FindSlotCandidatesOptions = {
  resolver?: ReferenceResolver;
  resolutionTimeoutMs?: number;
  resolutionDeadlineMs?: number;
  maxConcurrentResolutions?: number;
  resolutionConcurrency?: number;
  resolutionNow?: () => number;
};

type FilteredOutCounts = {
  duplicateBaseSpecies: number;
  outsideRequestedRegulation: number;
  gapMismatch: number;
};

function findTypesInText(text: string | undefined): string[] {
  if (!text) {
    return [];
  }
  const lower = text.toLowerCase();
  return typeNames.filter((type) => new RegExp(`\\b${type.toLowerCase()}\\b`, "i").test(lower));
}

function buildCandidateBudget(options: FindSlotCandidatesOptions): ResolutionBudgetOptions {
  return {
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
}

function buildCandidateMeta() {
  return createResultMeta(
    [
      "Candidates are species-only shortlist entries from the package reference dataset matching requested role/type/gap criteria; no full moveset, item, ability, or SP spread is generated.",
      "Role matches use species learnset/ability/stat heuristics; covering moves listed are learnset capabilities, not selected moves.",
    ],
    [
      "Shortlist scoring is transparent heuristic ranking, not battle simulation or computed damage.",
      "Package reference membership does not establish legality in the current game regulation; package data records no historical regulation tags.",
      "At most 3 candidates are returned; the model must explain choices and trade-offs to the user.",
    ],
  );
}

function parseCandidateCriteria(
  input: FindSlotCandidatesInput,
  meta: ReturnType<typeof buildCandidateMeta>,
):
  | { roleText: string; gapText: string; wantedTypes: string[]; limit: number }
  | { response: Record<string, unknown> } {
  if (!Number.isInteger(input.slot) || input.slot < 1 || input.slot > 6) {
    return {
      response: {
        status: "invalid_input",
        message: `slot must be an integer from 1 to 6; got ${String(input.slot)}.`,
        meta,
      },
    };
  }
  const roleText = input.role?.trim() ?? "";
  const gapText = input.gap?.trim() ?? "";
  const wantedTypes = input.types ?? [];
  if (wantedTypes.some((type) => !isKnownType(type))) {
    return {
      response: {
        status: "unknown_reference",
        message: "types must contain known type names from the reference chart.",
        unknownTypes: wantedTypes.filter((type) => !isKnownType(type)),
        meta,
      },
    };
  }
  if (wantedTypes.length > 2) {
    return {
      response: { status: "invalid_input", message: "Provide at most 2 wanted types.", meta },
    };
  }
  const limit = Math.max(1, Math.min(Math.trunc(input.limit ?? 3), 3));
  return { roleText, gapText, wantedTypes, limit };
}

function resolveCandidateRole(
  roleText: string,
  gapText: string,
  gapTypes: string[],
  wantedTypes: string[],
  meta: ReturnType<typeof buildCandidateMeta>,
): { effectiveRole: string; roleFromGap: boolean } | { response: Record<string, unknown> } {
  let effectiveRole = roleText;
  let roleFromGap = false;
  if (effectiveRole === "" && gapText !== "" && gapTypes.length === 0) {
    const probe = matchRoleRequest(gapText, Object.values(pokemonByKey)[0]);
    if (probe.recognized) {
      effectiveRole = gapText;
      roleFromGap = true;
    }
  }
  if (effectiveRole !== "") {
    const probe = matchRoleRequest(effectiveRole, Object.values(pokemonByKey)[0]);
    if (!probe.recognized) {
      return { response: { status: "invalid_input", message: probe.description, meta } };
    }
  }
  if (effectiveRole === "" && wantedTypes.length === 0 && gapTypes.length === 0 && gapText === "") {
    return {
      response: {
        status: "invalid_input",
        message: "Provide at least one criterion: role, types, or gap. No full team is generated.",
        meta,
      },
    };
  }
  return { effectiveRole, roleFromGap };
}

function resolveCandidateRegulation(
  input: FindSlotCandidatesInput,
  meta: ReturnType<typeof buildCandidateMeta>,
):
  | { requestedTag: string | null; regulationFilter: Record<string, unknown> }
  | { response: Record<string, unknown> } {
  let regulationFilter: Record<string, unknown> = {
    requested: null,
    knownInSnapshot: null,
    status: "not_requested",
    appliedAsFilter: false,
    candidatePool: "all package reference species entries",
    caveat:
      "No regulation filter requested; candidates are package reference entries only and are not a current-regulation legality claim.",
  };
  let requestedTag: string | null = null;
  if (input.regulation !== undefined && input.regulation.trim() !== "") {
    requestedTag = normalizeRegulationTag(input.regulation);
    if (!snapshotRegulations.includes(requestedTag)) {
      return {
        response: {
          status: "unknown_regulation",
          requestedRegulation: requestedTag,
          knownSnapshotRegulations: snapshotRegulations,
          candidates: [],
          message: `Regulation tag "${requestedTag}" is not recorded in the package reference dataset; cannot filter or certify candidates for an unknown regulation.`,
          meta,
        },
      };
    }
    regulationFilter = {
      requested: requestedTag,
      knownInSnapshot: true,
      status: "applied_snapshot_filter",
      appliedAsFilter: true,
      candidatePool: "package reference species with recorded regulation tags",
      caveat:
        "Filtering uses recorded reference tags when present; package data records no historical regulation tags, so filtering does not establish current-regulation legality.",
    };
  }
  return { requestedTag, regulationFilter };
}

function gatherExistingRoster(inspection: RosterInspection, excludedSlot: number) {
  const existingBaseSpecies = new Set<string>();
  const existingTypes: string[][] = [];
  const existingMoveTypes = new Set<string>();
  for (const slot of inspection.slots) {
    if (slot.empty || slot.slot === excludedSlot) {
      continue;
    }
    if (slot.baseSpecies) {
      existingBaseSpecies.add(slot.baseSpecies);
    }
    if (slot.species?.status === "ok") {
      existingTypes.push(slot.species.entry.types);
    }
    for (const move of slot.moves) {
      if (move.status === "resolved" && move.entry && move.entry.category !== "Status") {
        existingMoveTypes.add(move.entry.type);
      }
    }
  }
  return { existingBaseSpecies, existingTypes, existingMoveTypes };
}

function computeClusteredWeaknesses(existingTypes: string[][]) {
  const weaknessCounts = new Map<string, number>();
  for (const type of typeNames) {
    weaknessCounts.set(type, 0);
  }
  for (const types of existingTypes) {
    if (types.length === 0) {
      continue;
    }
    const { byType } = getDefensiveMultipliers(types);
    for (const attacking of typeNames) {
      if ((byType[attacking] ?? 1) > 1) {
        weaknessCounts.set(attacking, (weaknessCounts.get(attacking) ?? 0) + 1);
      }
    }
  }
  return [...weaknessCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}

function computeExistingOffense(existingMoveTypes: Set<string>) {
  const existingMoveTypeList = [...existingMoveTypes].filter((type) => isKnownType(type));
  let missingOffensiveTypes: string[] = [];
  let coverageStatus = "unknown_no_resolved_damaging_moves";
  if (existingMoveTypeList.length > 0) {
    const raw = getOffensiveMultipliers(existingMoveTypeList);
    const groups = groupOffensive(raw.byType);
    missingOffensiveTypes = [...groups.neutral, ...groups.resisted, ...groups.immune];
    ({ coverageStatus } = raw);
  }
  return { missingOffensiveTypes, coverageStatus };
}

function buildGapTypes(
  primaryGapTypes: string[],
  clusteredWeaknesses: { type: string; count: number }[],
  missingOffensiveTypes: string[],
) {
  const defensiveGapTypes = [
    ...new Set(
      primaryGapTypes.length > 0 ? primaryGapTypes : clusteredWeaknesses.map((entry) => entry.type),
    ),
  ].filter((type) => isKnownType(type));
  const offensiveGapTypes = [
    ...new Set(primaryGapTypes.length > 0 ? primaryGapTypes : missingOffensiveTypes),
  ].filter((type) => isKnownType(type));
  return { defensiveGapTypes, offensiveGapTypes };
}

function collectCandidatePool(requestedTag: string | null, existingBaseSpecies: Set<string>) {
  const candidates: Candidate[] = [];
  const filteredOut: FilteredOutCounts = {
    duplicateBaseSpecies: 0,
    outsideRequestedRegulation: 0,
    gapMismatch: 0,
  };
  const regulationsByAssetKey =
    requestedTag === null
      ? null
      : new Map(
          Object.entries(pokemonByKey).map(
            ([assetKey, entry]) => [assetKey, new Set(entry.regulations)] as const,
          ),
        );
  for (const [assetKey, entry] of Object.entries(pokemonByKey)) {
    if (
      requestedTag !== null &&
      !(regulationsByAssetKey?.get(assetKey)?.has(requestedTag) ?? false)
    ) {
      filteredOut.outsideRequestedRegulation += 1;
      continue;
    }
    const dexSpecies = lookupDexSpecies(assetKey);
    const baseSpecies = normalizedBaseSpeciesKey(assetKey);
    if (existingBaseSpecies.has(baseSpecies)) {
      filteredOut.duplicateBaseSpecies += 1;
      continue;
    }
    candidates.push({
      assetKey,
      canonicalName: assetKey,
      entry,
      dexId: dexSpecies.exists ? dexSpecies.id : assetKey.toLowerCase(),
    });
  }
  return { candidates, filteredOut };
}

export async function findSlotCandidates(
  context: { roster: Roster; battleFormat: BattleFormat },
  input: FindSlotCandidatesInput,
  options: FindSlotCandidatesOptions = {},
): Promise<Record<string, unknown>> {
  const budget: ResolutionBudgetOptions = buildCandidateBudget(options);
  const resolver = ensureBoundedReferenceResolver(
    options.resolver ?? getSharedReferenceResolver(),
    budget,
  );
  const meta = buildCandidateMeta();
  const criteria = parseCandidateCriteria(input, meta);
  if ("response" in criteria) {
    return criteria.response;
  }
  const { roleText, gapText, wantedTypes, limit } = criteria;
  const gapTypes = findTypesInText(gapText);
  const role = resolveCandidateRole(roleText, gapText, gapTypes, wantedTypes, meta);
  if ("response" in role) {
    return role.response;
  }
  const { effectiveRole, roleFromGap } = role;
  const regulation = resolveCandidateRegulation(input, meta);
  if ("response" in regulation) {
    return regulation.response;
  }
  const { requestedTag, regulationFilter } = regulation;
  const inspection = await inspectRoster(context.roster, resolver);
  const { existingBaseSpecies, existingTypes, existingMoveTypes } = gatherExistingRoster(
    inspection,
    input.slot,
  );
  const clusteredWeaknesses = computeClusteredWeaknesses(existingTypes);
  const { missingOffensiveTypes, coverageStatus } = computeExistingOffense(existingMoveTypes);
  const primaryGapTypes = gapTypes.filter((type) => isKnownType(type));
  const { defensiveGapTypes, offensiveGapTypes } = buildGapTypes(
    primaryGapTypes,
    clusteredWeaknesses,
    missingOffensiveTypes,
  );

  const targetSlot = inspection.slots[input.slot - 1];
  const replaces =
    targetSlot && !targetSlot.empty
      ? (targetSlot.speciesName ?? (targetSlot.species as { input?: string } | null)?.input ?? null)
      : null;
  const { candidates, filteredOut } = collectCandidatePool(requestedTag, existingBaseSpecies);
  const scoringContext: CandidateScoringContext = {
    effectiveRole,
    wantedTypes,
    gapText,
    primaryGapTypes,
    defensiveGapTypes,
    offensiveGapTypes,
  };
  const { scored, gapMismatchCount } = scoreCandidatePool(candidates, scoringContext);
  filteredOut.gapMismatch += gapMismatchCount;
  scored.sort((a, b) => b.score - a.score || a.canonicalName.localeCompare(b.canonicalName));
  const shortlist = scored.slice(0, limit).map((entry) => entry.candidate);
  return {
    status: "ok",
    slot: input.slot,
    replaces,
    criteria: {
      role: effectiveRole === "" ? null : effectiveRole,
      roleFromGap,
      wantedTypes,
      gapText: gapText === "" ? null : gapText,
      gapTypes: primaryGapTypes,
      regulation: requestedTag,
      limit,
    },
    regulationFilter,
    currentGaps: {
      clusteredWeaknesses,
      missingOffensiveTypes,
      coverageStatus,
      gapTypesUsedForDefense: defensiveGapTypes,
      gapTypesUsedForOffense: offensiveGapTypes,
      note:
        primaryGapTypes.length > 0
          ? "Parsed gap type names are used in both directions as a heuristic: defensively (candidate resists or is immune to that attacking type) and offensively (candidate learnset has damaging moves super effective against that defending type). This dual interpretation is not a battle guarantee."
          : "Gap scoring uses current team weaknesses and missing offensive coverage from confirmed roster data; this is a heuristic, not a battle guarantee.",
    },
    excludedCounts: filteredOut,
    candidates: shortlist,
    shortlistCount: shortlist.length,
    guideline:
      "Shortlist only: present up to 3 options with trade-offs and ask the user which direction to explore; do not generate a full team.",
    meta,
  };
}
