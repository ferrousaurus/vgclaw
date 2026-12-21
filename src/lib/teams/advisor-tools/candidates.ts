import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import {
  createResultMeta,
  movesByKey,
  normalizeRegulationTag,
  pokemonByKey,
  snapshotRegulations,
  typeNames,
  type PokemonEntry,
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
import { inspectRoster } from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";
import { getCapabilities, matchRoleRequest } from "#vgclaw/lib/teams/advisor-tools/roles.ts";
import {
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  getTypeMultiplier,
  groupOffensive,
  isKnownType,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

export type FindSlotCandidatesInput = {
  slot: number;
  role?: string;
  types?: string[];
  gap?: string;
  regulation?: string;
  limit?: number;
};

type Candidate = { assetKey: string; canonicalName: string; entry: PokemonEntry; dexId: string };

function findTypesInText(text: string | undefined): string[] {
  if (!text) {
    return [];
  }
  const lower = text.toLowerCase();
  return typeNames.filter((type) => new RegExp(`\\b${type.toLowerCase()}\\b`, "i").test(lower));
}
function learnsetDamagingMoveTypes(entry: PokemonEntry): string[] {
  const types = new Set<string>();
  for (const moveName of entry.moves) {
    const move = movesByKey[moveName];
    if (move && move.category !== "Status" && isKnownType(move.type)) {
      types.add(move.type);
    }
  }
  return [...types];
}
function movesCoveringDefendingType(entry: PokemonEntry, defendingType: string): string[] {
  const evidence: string[] = [];
  if (!isKnownType(defendingType)) {
    return evidence;
  }
  for (const moveName of entry.moves) {
    const move = movesByKey[moveName];
    if (!move || move.category === "Status") {
      continue;
    }
    const multiplier = getTypeMultiplier(move.type, defendingType);
    if (multiplier !== null && multiplier > 1) {
      evidence.push(moveName);
    }
  }
  return evidence;
}
function typeMatchBonus(wantedCount: number, overlapCount: number): number {
  if (wantedCount === 0) {
    return 0;
  }
  if (overlapCount >= wantedCount) {
    return 2 * wantedCount + 1;
  }
  return 2 * overlapCount;
}

export async function findSlotCandidates(
  context: { roster: Roster; battleFormat: BattleFormat },
  input: FindSlotCandidatesInput,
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
      "Candidates are species-only shortlist entries from the package reference dataset matching requested role/type/gap criteria; no full moveset, item, ability, or SP spread is generated.",
      "Role matches use species learnset/ability/stat heuristics; covering moves listed are learnset capabilities, not selected moves.",
    ],
    [
      "Shortlist scoring is transparent heuristic ranking, not battle simulation or computed damage.",
      "Package reference membership does not establish legality in the current game regulation; package data records no historical regulation tags.",
      "At most 3 candidates are returned; the model must explain choices and trade-offs to the user.",
    ],
  );
  if (!Number.isInteger(input.slot) || input.slot < 1 || input.slot > 6) {
    return {
      status: "invalid_input",
      message: `slot must be an integer from 1 to 6; got ${String(input.slot)}.`,
      meta,
    };
  }
  const roleText = input.role?.trim() ?? "";
  const gapText = input.gap?.trim() ?? "";
  const wantedTypes = input.types ?? [];
  if (wantedTypes.some((type) => !isKnownType(type))) {
    return {
      status: "unknown_reference",
      message: "types must contain known type names from the reference chart.",
      unknownTypes: wantedTypes.filter((type) => !isKnownType(type)),
      meta,
    };
  }
  if (wantedTypes.length > 2) {
    return { status: "invalid_input", message: "Provide at most 2 wanted types.", meta };
  }
  const limit = Math.max(1, Math.min(Math.trunc(input.limit ?? 3), 3));
  const gapTypes = findTypesInText(gapText);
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
      return { status: "invalid_input", message: probe.description, meta };
    }
  }
  if (effectiveRole === "" && wantedTypes.length === 0 && gapTypes.length === 0 && gapText === "") {
    return {
      status: "invalid_input",
      message: "Provide at least one criterion: role, types, or gap. No full team is generated.",
      meta,
    };
  }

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
        status: "unknown_regulation",
        requestedRegulation: requestedTag,
        knownSnapshotRegulations: snapshotRegulations,
        candidates: [],
        message: `Regulation tag "${requestedTag}" is not recorded in the package reference dataset; cannot filter or certify candidates for an unknown regulation.`,
        meta,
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

  const inspection = await inspectRoster(context.roster, resolver);
  const existingBaseSpecies = new Set<string>();
  const existingTypes: string[][] = [];
  const existingMoveTypes = new Set<string>();
  for (const slot of inspection.slots) {
    if (slot.empty || slot.slot === input.slot) {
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
  const clusteredWeaknesses = [...weaknessCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  const existingMoveTypeList = [...existingMoveTypes].filter((type) => isKnownType(type));
  let missingOffensiveTypes: string[] = [];
  let coverageStatus = "unknown_no_resolved_damaging_moves";
  if (existingMoveTypeList.length > 0) {
    const raw = getOffensiveMultipliers(existingMoveTypeList);
    const groups = groupOffensive(raw.byType);
    missingOffensiveTypes = [...groups.neutral, ...groups.resisted, ...groups.immune];
    ({ coverageStatus } = raw);
  }
  const primaryGapTypes = gapTypes.filter((type) => isKnownType(type));
  const defensiveGapTypes = [
    ...new Set(
      primaryGapTypes.length > 0 ? primaryGapTypes : clusteredWeaknesses.map((entry) => entry.type),
    ),
  ].filter((type) => isKnownType(type));
  const offensiveGapTypes = [
    ...new Set(primaryGapTypes.length > 0 ? primaryGapTypes : missingOffensiveTypes),
  ].filter((type) => isKnownType(type));

  const targetSlot = inspection.slots[input.slot - 1];
  const replaces =
    targetSlot && !targetSlot.empty
      ? (targetSlot.speciesName ?? (targetSlot.species as { input?: string } | null)?.input ?? null)
      : null;
  const candidates: Candidate[] = [];
  const filteredOut = { duplicateBaseSpecies: 0, outsideRequestedRegulation: 0, gapMismatch: 0 };
  for (const [assetKey, entry] of Object.entries(pokemonByKey)) {
    if (requestedTag !== null && !(entry.regulations ?? []).includes(requestedTag)) {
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

  const scored: (Record<string, unknown> & { score: number; canonicalName: string })[] = [];
  for (const candidate of candidates) {
    let roleReview = null;
    let roleBonus = 0;
    if (effectiveRole !== "") {
      const roleResult = matchRoleRequest(effectiveRole, candidate.entry);
      if (!roleResult.matched) {
        continue;
      }
      roleReview = roleResult;
      roleBonus = 3;
    }
    const typeOverlap =
      wantedTypes.length > 0
        ? wantedTypes.filter((wanted) => candidate.entry.types.includes(wanted))
        : [];
    if (wantedTypes.length > 0 && typeOverlap.length === 0) {
      continue;
    }
    const typeBonus = typeMatchBonus(wantedTypes.length, typeOverlap.length);
    const candidateDefense = getDefensiveMultipliers(candidate.entry.types).byType;
    let defensiveGapBonus = 0;
    const defensiveEvidence: string[] = [];
    const tradeoffWeaknesses: string[] = [];
    for (const gapType of defensiveGapTypes) {
      const multiplier = candidateDefense[gapType] ?? 1;
      const isPrimary = primaryGapTypes.includes(gapType);
      if (multiplier === 0) {
        defensiveGapBonus += isPrimary ? 3 : 2;
        defensiveEvidence.push(`Immune to ${gapType} by type chart.`);
      } else if (multiplier < 1) {
        defensiveGapBonus += isPrimary ? 2 : 1;
        defensiveEvidence.push(`Resists ${gapType} (${multiplier}x).`);
      } else if (multiplier > 1) {
        defensiveGapBonus -= 1;
        tradeoffWeaknesses.push(`Weak to ${gapType} (${multiplier}x).`);
      }
    }
    const candidateMoveTypes = learnsetDamagingMoveTypes(candidate.entry);
    let offensiveGapBonus = 0;
    const offensiveEvidence: { defendingType: string; moves: string[] }[] = [];
    if (candidateMoveTypes.length > 0) {
      const candidateOffense = getOffensiveMultipliers(candidateMoveTypes).byType;
      for (const gapType of offensiveGapTypes) {
        if ((candidateOffense[gapType] ?? 1) > 1) {
          const isPrimary = primaryGapTypes.includes(gapType);
          offensiveGapBonus += isPrimary ? 2 : 1;
          offensiveEvidence.push({
            defendingType: gapType,
            moves: movesCoveringDefendingType(candidate.entry, gapType).slice(0, 4),
          });
        }
      }
    }
    if (
      gapText !== "" &&
      primaryGapTypes.length > 0 &&
      defensiveEvidence.length === 0 &&
      offensiveEvidence.length === 0
    ) {
      filteredOut.gapMismatch += 1;
      continue;
    }
    const score = roleBonus + typeBonus + defensiveGapBonus + offensiveGapBonus;
    const tradeoffs: string[] = [
      "Species shortlist only; no moves, ability, item, or SP spread is chosen here.",
    ];
    for (const weakness of tradeoffWeaknesses) {
      tradeoffs.push(weakness);
    }
    if (roleReview && roleReview.evidence.length === 0) {
      tradeoffs.push("Role matched by heuristic with little learnset evidence.");
    }
    if (defensiveEvidence.length === 0 && offensiveEvidence.length === 0) {
      tradeoffs.push("Does not address the tracked current gaps.");
    }
    if (candidate.entry.types.length > 0) {
      tradeoffs.push(
        `Its types ${candidate.entry.types.join("/")} add their own matchup profile to the team.`,
      );
    }
    scored.push({
      canonicalName: candidate.canonicalName,
      score,
      candidate: {
        species: candidate.canonicalName,
        assetKey: candidate.assetKey,
        dexId: candidate.dexId,
        editorId: candidate.dexId,
        types: candidate.entry.types,
        baseStats: candidate.entry.baseStats,
        abilities: candidate.entry.abilities,
        conditionalMegaAbilities: getCapabilities(candidate.entry).conditionalMegaAbilities,
        megaForms: (candidate.entry.mega ?? []).map((mega) => ({
          name: mega.name,
          item: mega.item,
          ability: mega.ability,
          types: mega.types,
          conditional: true,
          note: "Conditional on holding the matching Mega Stone and Mega Evolving; no moves, item, ability, or SP are assigned as a completed set.",
        })),
        regulations: candidate.entry.regulations ?? [],
        roleReview,
        typeMatch: { requestedTypes: wantedTypes, matchedTypes: typeOverlap },
        scoring: {
          total: score,
          breakdown: { roleBonus, typeBonus, defensiveGapBonus, offensiveGapBonus },
          explanation:
            "Total = role bonus + type match bonus + defensive gap coverage - added weakness penalty + offensive gap coverage; ties break alphabetically by species name.",
        },
        gapCoverage: { defensiveEvidence, offensiveEvidence, tradeoffWeaknesses },
        tradeoffs,
      },
    });
  }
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
