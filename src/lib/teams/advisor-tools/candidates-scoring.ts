import { movesByKey, type PokemonEntry } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getCapabilities,
  matchRoleRequest,
  type RoleRequestResult,
} from "#vgclaw/lib/teams/advisor-tools/roles.ts";
import {
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  getTypeMultiplier,
  isKnownType,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

export type Candidate = {
  assetKey: string;
  canonicalName: string;
  entry: PokemonEntry;
  dexId: string;
};

export type CandidateScoringContext = {
  effectiveRole: string;
  wantedTypes: string[];
  gapText: string;
  primaryGapTypes: string[];
  defensiveGapTypes: string[];
  offensiveGapTypes: string[];
};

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

function scoreDefensiveGaps(
  candidateDefense: Record<string, number>,
  primaryGapTypes: string[],
  defensiveGapTypes: string[],
) {
  let defensiveGapBonus = 0;
  const defensiveEvidence: string[] = [];
  const tradeoffWeaknesses: string[] = [];
  const primaryGapTypeSet = new Set(primaryGapTypes);
  for (const gapType of defensiveGapTypes) {
    const multiplier = candidateDefense[gapType] ?? 1;
    const isPrimary = primaryGapTypeSet.has(gapType);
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
  return { defensiveGapBonus, defensiveEvidence, tradeoffWeaknesses };
}

function scoreOffensiveGaps(
  entry: PokemonEntry,
  candidateMoveTypes: string[],
  primaryGapTypes: string[],
  offensiveGapTypes: string[],
) {
  let offensiveGapBonus = 0;
  const offensiveEvidence: { defendingType: string; moves: string[] }[] = [];
  const primaryGapTypeSet = new Set(primaryGapTypes);
  if (candidateMoveTypes.length > 0) {
    const candidateOffense = getOffensiveMultipliers(candidateMoveTypes).byType;
    for (const gapType of offensiveGapTypes) {
      if ((candidateOffense[gapType] ?? 1) > 1) {
        const isPrimary = primaryGapTypeSet.has(gapType);
        offensiveGapBonus += isPrimary ? 2 : 1;
        offensiveEvidence.push({
          defendingType: gapType,
          moves: movesCoveringDefendingType(entry, gapType).slice(0, 4),
        });
      }
    }
  }
  return { offensiveGapBonus, offensiveEvidence };
}

function buildTradeoffs(
  candidate: Candidate,
  roleReview: RoleRequestResult | null,
  defensiveEvidence: string[],
  offensiveEvidence: { defendingType: string; moves: string[] }[],
  tradeoffWeaknesses: string[],
): string[] {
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
  return tradeoffs;
}

type CandidateSummaryData = {
  score: number;
  roleReview: RoleRequestResult | null;
  wantedTypes: string[];
  typeOverlap: string[];
  roleBonus: number;
  typeBonus: number;
  defensiveGapBonus: number;
  offensiveGapBonus: number;
  defensiveEvidence: string[];
  offensiveEvidence: { defendingType: string; moves: string[] }[];
  tradeoffWeaknesses: string[];
  tradeoffs: string[];
};

function buildCandidateSummary(candidate: Candidate, data: CandidateSummaryData) {
  return {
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
    roleReview: data.roleReview,
    typeMatch: { requestedTypes: data.wantedTypes, matchedTypes: data.typeOverlap },
    scoring: {
      total: data.score,
      breakdown: {
        roleBonus: data.roleBonus,
        typeBonus: data.typeBonus,
        defensiveGapBonus: data.defensiveGapBonus,
        offensiveGapBonus: data.offensiveGapBonus,
      },
      explanation:
        "Total = role bonus + type match bonus + defensive gap coverage - added weakness penalty + offensive gap coverage; ties break alphabetically by species name.",
    },
    gapCoverage: {
      defensiveEvidence: data.defensiveEvidence,
      offensiveEvidence: data.offensiveEvidence,
      tradeoffWeaknesses: data.tradeoffWeaknesses,
    },
    tradeoffs: data.tradeoffs,
  };
}

type CandidateScoreOutcome =
  | { kind: "excluded" }
  | { kind: "gap_mismatch" }
  | {
      kind: "scored";
      entry: {
        canonicalName: string;
        score: number;
        candidate: ReturnType<typeof buildCandidateSummary>;
      };
    };

function scoreCandidate(
  candidate: Candidate,
  context: CandidateScoringContext,
): CandidateScoreOutcome {
  let roleReview: RoleRequestResult | null = null;
  let roleBonus = 0;
  if (context.effectiveRole !== "") {
    const roleResult = matchRoleRequest(context.effectiveRole, candidate.entry);
    if (!roleResult.matched) {
      return { kind: "excluded" };
    }
    roleReview = roleResult;
    roleBonus = 3;
  }
  const candidateTypeSet = new Set(candidate.entry.types);
  const typeOverlap =
    context.wantedTypes.length > 0
      ? context.wantedTypes.filter((wanted) => candidateTypeSet.has(wanted))
      : [];
  if (context.wantedTypes.length > 0 && typeOverlap.length === 0) {
    return { kind: "excluded" };
  }
  const typeBonus = typeMatchBonus(context.wantedTypes.length, typeOverlap.length);
  const candidateDefense = getDefensiveMultipliers(candidate.entry.types).byType;
  const { defensiveGapBonus, defensiveEvidence, tradeoffWeaknesses } = scoreDefensiveGaps(
    candidateDefense,
    context.primaryGapTypes,
    context.defensiveGapTypes,
  );
  const candidateMoveTypes = learnsetDamagingMoveTypes(candidate.entry);
  const { offensiveGapBonus, offensiveEvidence } = scoreOffensiveGaps(
    candidate.entry,
    candidateMoveTypes,
    context.primaryGapTypes,
    context.offensiveGapTypes,
  );
  if (
    context.gapText !== "" &&
    context.primaryGapTypes.length > 0 &&
    defensiveEvidence.length === 0 &&
    offensiveEvidence.length === 0
  ) {
    return { kind: "gap_mismatch" };
  }
  const score = roleBonus + typeBonus + defensiveGapBonus + offensiveGapBonus;
  const tradeoffs = buildTradeoffs(
    candidate,
    roleReview,
    defensiveEvidence,
    offensiveEvidence,
    tradeoffWeaknesses,
  );
  return {
    kind: "scored",
    entry: {
      canonicalName: candidate.canonicalName,
      score,
      candidate: buildCandidateSummary(candidate, {
        score,
        roleReview,
        wantedTypes: context.wantedTypes,
        typeOverlap,
        roleBonus,
        typeBonus,
        defensiveGapBonus,
        offensiveGapBonus,
        defensiveEvidence,
        offensiveEvidence,
        tradeoffWeaknesses,
        tradeoffs,
      }),
    },
  };
}

export function scoreCandidatePool(
  candidates: Candidate[],
  context: CandidateScoringContext,
): {
  scored: (Record<string, unknown> & { score: number; canonicalName: string })[];
  gapMismatchCount: number;
} {
  const scored: (Record<string, unknown> & { score: number; canonicalName: string })[] = [];
  let gapMismatchCount = 0;
  for (const candidate of candidates) {
    const outcome = scoreCandidate(candidate, context);
    if (outcome.kind === "excluded") {
      continue;
    }
    if (outcome.kind === "gap_mismatch") {
      gapMismatchCount += 1;
      continue;
    }
    scored.push(outcome.entry);
  }
  return { scored, gapMismatchCount };
}
