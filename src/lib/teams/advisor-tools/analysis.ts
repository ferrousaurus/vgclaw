import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { createResultMeta, typeNames } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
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
import {
  baseEvidence,
  buildMembers,
  hasBaseRole,
  type ResolvedMember,
} from "#vgclaw/lib/teams/advisor-tools/analysis-members.ts";
import {
  buildArchetypeHypotheses,
  buildPairEvidence,
  buildWinConditions,
} from "#vgclaw/lib/teams/advisor-tools/analysis-pairs.ts";
import { buildDoublesBringFour } from "#vgclaw/lib/teams/advisor-tools/analysis-bring-four.ts";

function buildTeamDefense(members: ResolvedMember[]) {
  const counts = new Map<string, number[]>();
  for (const type of typeNames) {
    counts.set(type, []);
  }
  for (const member of members) {
    if (member.types.length === 0) {
      continue;
    }
    const { byType } = getDefensiveMultipliers(member.types);
    for (const attacking of typeNames) {
      if ((byType[attacking] ?? 1) > 1) {
        counts.get(attacking)?.push(member.slot);
      }
    }
  }
  const weaknessCounts = [...counts.entries()]
    .filter(([, slots]) => slots.length > 0)
    .map(([type, slots]) => ({ type, count: slots.length, slots }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return {
    weaknessCounts,
    severeWeaknesses: weaknessCounts.filter((entry) => entry.count >= 3),
    clusteredWeaknesses: weaknessCounts.filter((entry) => entry.count >= 2),
  };
}

function buildTeamOffense(members: ResolvedMember[]) {
  const moveTypes = [...new Set(members.flatMap((member) => member.damagingMoveTypes))];
  if (moveTypes.length === 0) {
    return {
      resolvedMoveTypes: [],
      byType: {},
      superEffective: [],
      resisted: [],
      immune: [],
      neutral: [],
      coverageStatus: "unknown_no_resolved_damaging_moves",
      note: "No confirmed damaging move types; offensive coverage is unknown rather than neutral. Not a damage calculation.",
    };
  }
  const raw = getOffensiveMultipliers(moveTypes);
  return {
    resolvedMoveTypes: moveTypes,
    byType: raw.byType,
    ...groupOffensive(raw.byType),
    coverageStatus: "computed_from_actual_move_types",
    note: "Offensive coverage uses only the types of confirmed damaging moves; it is not a damage calculation.",
  };
}

function buildSinglesAnalysis(members: ResolvedMember[]) {
  const present = (role: string) =>
    members
      .filter((member) => hasBaseRole(member, role))
      .map((member) => ({
        slot: member.slot,
        species: member.species,
        evidence: baseEvidence(member, role),
      }));
  const hazards = present("hazard_setter");
  const pivots = present("pivot");
  const statusPressure = present("status_pressure");
  return {
    status: "available",
    methodNote:
      "Singles analysis lists confirmed hazard, pivot, and status tools from actual moves; it does not use doubles bring-four assumptions and does not compute damage.",
    hazards: {
      present: hazards,
      gapNote:
        hazards.length === 0
          ? "No confirmed entry-hazard move is present in populated slots."
          : "Confirmed hazard tools listed; hazard impact is not simulated.",
    },
    pivots: {
      present: pivots,
      gapNote:
        pivots.length === 0
          ? "No confirmed pivot move is present in populated slots."
          : "Confirmed pivot tools listed; switch dynamics are not simulated.",
    },
    statusPressure: {
      present: statusPressure,
      gapNote:
        statusPressure.length === 0
          ? "No confirmed status-pressure move is present in populated slots."
          : "Confirmed status tools listed; status interactions are not simulated.",
    },
  };
}

export async function analyzeTeamStructure(
  context: { roster: Roster; battleFormat: BattleFormat },
  options: {
    resolver?: ReferenceResolver;
    resolutionTimeoutMs?: number;
    resolutionDeadlineMs?: number;
    maxConcurrentResolutions?: number;
    resolutionConcurrency?: number;
    resolutionNow?: () => number;
  } = {},
) {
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
  const inspection = await inspectRoster(context.roster, resolver);
  const members = buildMembers(inspection);
  const meta = createResultMeta(
    [
      "Team analysis is derived only from the server-bound roster snapshot and installed package-backed @pkmn reference dataset.",
      "Roles, archetypes, pair evidence, win conditions, and bring-four subsets are transparent heuristics or hypotheses from confirmed data.",
      "Speed values use level 50, fixed 31 IVs, and native SP (0-32 per stat, 66 total): floor((baseSpeed + 20 + Spe SP) * nature modifier). Traditional EV math is not used. Unresolved natures yield unknown speed instead of assuming neutral.",
      "Conditional Mega-derived weather and speed abilities remain in conditional Mega profiles and tagged roles; they are excluded from base weather conflict evidence and base bring-four scoring.",
    ],
    [
      "No battle simulation or computed damage is performed; do not treat heuristic scores as damage or win-probability estimates.",
      "Missing or unresolved references are reported explicitly and make related conclusions unknown or incomplete.",
      "Doubles bring-four analysis is gated to at least 4 populated slots; singles reports hazards/pivots/status instead and never reuses doubles bring-four logic.",
    ],
  );
  return {
    status: "ok",
    battleFormat: context.battleFormat,
    populatedSlots: members.map((member) => member.slot),
    emptySlots: inspection.slots.filter((slot) => slot.empty).map((slot) => slot.slot),
    complete: members.length === 6,
    partial: members.length < 6,
    populationNote:
      members.length < 6
        ? `Roster is partial: ${members.length}/6 slots populated; analysis covers confirmed slots only.`
        : "Roster has 6 populated slots; incomplete or unresolved fields are still reported.",
    members,
    speedTiers: members
      .filter((member) => member.speed !== null)
      .sort((a, b) => (b.speed?.computedSpeed ?? 0) - (a.speed?.computedSpeed ?? 0))
      .map((member) => ({
        slot: member.slot,
        species: member.species,
        computedSpeed: member.speed?.computedSpeed ?? null,
        baseSpeed: member.speed?.baseSpeed ?? null,
        spePoints: member.speed?.spePoints ?? null,
        nature: member.speed?.nature ?? null,
        formulaNote: member.speed?.formulaNote ?? null,
      })),
    teamDefensiveProfile: buildTeamDefense(members),
    teamOffensiveCoverage: buildTeamOffense(members),
    roleSummary: members.map((member) => ({
      slot: member.slot,
      species: member.species,
      roles: member.roles,
      abilityImmunities: member.abilityName ? describeAbilityImmunity(member.abilityName) : null,
      megaForm: member.megaForm,
    })),
    megaCandidates: members
      .filter((member) => member.megaForm !== null)
      .map((member) => ({
        slot: member.slot,
        species: member.species,
        megaForm: member.megaForm,
        item: member.itemName,
      })),
    archetypeHypotheses: buildArchetypeHypotheses(members),
    pairEvidence: buildPairEvidence(members),
    winConditions: buildWinConditions(members),
    formatAnalysis:
      context.battleFormat === "doubles"
        ? { format: "doubles", bringFour: buildDoublesBringFour(members) }
        : {
            format: "singles",
            bringFour: {
              status: "not_applicable",
              reason: "Singles is 6v6; bring-four analysis applies to 4v4 doubles only.",
            },
            singlesAnalysis: buildSinglesAnalysis(members),
          },
    unknownReferences: members.flatMap((member) =>
      member.unknownReferences.map((reference) => ({ slot: member.slot, ...reference })),
    ),
    issues: inspection.issues,
    meta,
  };
}
