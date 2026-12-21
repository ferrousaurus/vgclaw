import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import type { ResultMeta } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  inspectRoster,
  type InspectedSlot,
} from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";
import {
  abilityImmunityCaveats,
  describeAbilityImmunity,
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupExtended,
  groupOffensive,
  isKnownType,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";
import type { ReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

export function emptyOffensiveGroups() {
  return {
    byType: {} as Record<string, number>,
    superEffective: [],
    resisted: [],
    immune: [],
    neutral: [],
    coverageStatus: "unknown_no_known_attack_types" as const,
  };
}

function buildDefensiveProfile(types: string[]) {
  const raw = getDefensiveMultipliers(types);
  return {
    types,
    byType: raw.byType,
    ...groupExtended(raw.byType),
    unknownTypes: raw.unknownTypes,
  };
}

function buildConditionalMegaProfile(slot: InspectedSlot) {
  if (!slot.megaForm) {
    return null;
  }
  const { megaForm } = slot;
  return {
    name: megaForm.name,
    item: megaForm.item,
    ability: megaForm.ability,
    types: megaForm.types,
    baseStats: megaForm.baseStats,
    conditional: true,
    defensive: buildDefensiveProfile(megaForm.types),
    abilityImmunities:
      describeAbilityImmunity(megaForm.ability).immuneTypes.length > 0
        ? [describeAbilityImmunity(megaForm.ability)]
        : [],
    note: "Conditional on holding the matching Mega Stone and Mega Evolving; not mixed into the base member defensive profile.",
  };
}

function collectSlotAbilityImmunities(
  slot: InspectedSlot,
  unknownReferences: Record<string, unknown>[],
) {
  const abilityImmunities: ReturnType<typeof describeAbilityImmunity>[] = [];
  if (slot.ability?.status === "resolved" && slot.ability.canonicalName) {
    abilityImmunities.push(describeAbilityImmunity(slot.ability.canonicalName));
  } else if (slot.ability === null) {
    unknownReferences.push({
      slot: slot.slot,
      field: "ability",
      status: "missing",
      message: "No ability selected; the member profile is incomplete.",
    });
  } else {
    unknownReferences.push({
      slot: slot.slot,
      field: "ability",
      reference: slot.ability.raw,
      status: slot.ability.status,
    });
  }
  return abilityImmunities;
}

function collectDamagingMoves(
  slot: InspectedSlot,
  unknownReferences: Record<string, unknown>[],
  allMoveTypes: Set<string>,
) {
  const damagingMoves: Record<string, unknown>[] = [];
  const memberMoveTypes = new Set<string>();
  for (const move of slot.moves) {
    if (move.status !== "resolved" || !move.entry || !move.canonicalName) {
      if (move.status !== "empty") {
        unknownReferences.push({
          slot: slot.slot,
          field: `moves[${move.index}]`,
          reference: move.raw,
          status: move.status,
        });
      }
      continue;
    }
    if (move.entry.category === "Status") {
      continue;
    }
    if (!isKnownType(move.entry.type)) {
      unknownReferences.push({
        slot: slot.slot,
        field: `moves[${move.index}]`,
        reference: move.canonicalName,
        status: "unknown_move_type",
      });
      continue;
    }
    memberMoveTypes.add(move.entry.type);
    allMoveTypes.add(move.entry.type);
    const offense = getOffensiveMultipliers([move.entry.type]);
    damagingMoves.push({
      index: move.index,
      canonicalName: move.canonicalName,
      type: move.entry.type,
      category: move.entry.category,
      power: move.entry.power,
      byType: offense.byType,
      superEffective: groupOffensive(offense.byType).superEffective,
      resisted: groupOffensive(offense.byType).resisted,
      immune: groupOffensive(offense.byType).immune,
      neutral: groupOffensive(offense.byType).neutral,
      coverageStatus: offense.coverageStatus,
    });
  }
  return { damagingMoves, memberMoveTypes };
}

function buildMemberMoveCoverage(memberMoveTypes: Set<string>): Record<string, unknown> {
  if (memberMoveTypes.size > 0) {
    const offense = getOffensiveMultipliers([...memberMoveTypes]);
    return {
      moveTypes: [...memberMoveTypes],
      byType: offense.byType,
      ...groupOffensive(offense.byType),
      coverageStatus: "computed_from_confirmed_damaging_moves",
      note: "Coverage uses only confirmed damaging move types; it is not a damage calculation.",
    };
  }
  return {
    moveTypes: [],
    ...emptyOffensiveGroups(),
    coverageStatus: "unknown_no_resolved_damaging_moves",
    note: "No confirmed resolved damaging moves; offensive coverage is unknown rather than neutral.",
  };
}

function collectSpeciesAndFieldUnknowns(
  slot: InspectedSlot,
  unknownReferences: Record<string, unknown>[],
) {
  if (slot.species?.status !== "ok") {
    unknownReferences.push({
      slot: slot.slot,
      field: "species",
      reference: (slot.species as { input?: string } | null)?.input ?? "",
      status: slot.species?.status ?? "unknown_reference",
    });
  }
  for (const issue of slot.issues) {
    if (
      issue.severity === "unknown" &&
      issue.field !== "species" &&
      issue.field !== "ability" &&
      !issue.field.startsWith("moves[")
    ) {
      unknownReferences.push({
        slot: slot.slot,
        field: issue.field,
        code: issue.code,
        message: issue.message,
      });
    }
  }
}

function buildRosterMember(
  slot: InspectedSlot,
  allMoveTypes: Set<string>,
  unknownReferences: Record<string, unknown>[],
) {
  const speciesResolved = slot.species?.status === "ok" ? slot.species : null;
  const types = speciesResolved?.entry.types ?? [];
  const defensive = speciesResolved && types.length > 0 ? buildDefensiveProfile(types) : null;
  const conditionalMegaProfile = buildConditionalMegaProfile(slot);
  const abilityImmunities = collectSlotAbilityImmunities(slot, unknownReferences);
  const { damagingMoves, memberMoveTypes } = collectDamagingMoves(
    slot,
    unknownReferences,
    allMoveTypes,
  );
  collectSpeciesAndFieldUnknowns(slot, unknownReferences);
  return {
    slot: slot.slot,
    species: {
      status: slot.species?.status ?? "unknown_reference",
      canonicalName: slot.speciesName,
      types,
    },
    defensive,
    conditionalMegaProfile,
    abilityImmunities,
    confirmedDamagingMoves: damagingMoves,
    moveCoverage: buildMemberMoveCoverage(memberMoveTypes),
    unknowns: slot.issues.filter(
      (issue) => issue.severity === "unknown" || issue.severity === "incomplete",
    ),
  };
}

function buildTeamDefensiveWeaknessCounts(members: Record<string, unknown>[]) {
  const weaknessCounts = new Map<string, number[]>();
  for (const member of members) {
    const { types } = member.species as { types: string[] };
    if (types.length === 0) {
      continue;
    }
    const { byType } = getDefensiveMultipliers(types);
    for (const attacking of Object.keys(byType)) {
      if ((byType[attacking] ?? 1) > 1) {
        const list = weaknessCounts.get(attacking) ?? [];
        list.push(member.slot as number);
        weaknessCounts.set(attacking, list);
      }
    }
  }
  return [...weaknessCounts.entries()]
    .map(([type, slots]) => ({ type, count: slots.length, slots }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}

function buildConfirmedMoveCoverage(allMoveTypes: Set<string>): Record<string, unknown> {
  if (allMoveTypes.size > 0) {
    const offense = getOffensiveMultipliers([...allMoveTypes]);
    return {
      moveTypes: [...allMoveTypes],
      byType: offense.byType,
      ...groupOffensive(offense.byType),
      coverageStatus: "computed_from_confirmed_damaging_move_types",
      note: "Team coverage uses only confirmed damaging move types; it is not a damage calculation.",
    };
  }
  return {
    moveTypes: [],
    ...emptyOffensiveGroups(),
    note: "No confirmed resolved damaging moves on populated members; offensive coverage is unknown.",
  };
}

export async function runRosterTypeMatchups(
  roster: Roster,
  resolver: ReferenceResolver,
  meta: ResultMeta,
): Promise<Record<string, unknown>> {
  const inspection = await inspectRoster(roster, resolver);
  const allMoveTypes = new Set<string>();
  const unknownReferences: Record<string, unknown>[] = [];
  const members: Record<string, unknown>[] = [];

  for (const slot of inspection.slots) {
    if (slot.empty) {
      continue;
    }
    members.push(buildRosterMember(slot, allMoveTypes, unknownReferences));
  }

  return {
    status: "ok",
    mode: "team_roster",
    populatedSlots: inspection.populatedSlots,
    emptySlots: inspection.slots.filter((slot) => slot.empty).map((slot) => slot.slot),
    members,
    teamDefensiveWeaknessCounts: buildTeamDefensiveWeaknessCounts(members),
    confirmedMoveCoverage: buildConfirmedMoveCoverage(allMoveTypes),
    abilityImmunityCaveats,
    unknownReferences,
    note:
      inspection.populatedSlots.length === 0
        ? "The bound roster has no populated members; no team matchup profile is available."
        : "Team matchup profile uses confirmed bound roster types, abilities, and confirmed damaging moves; no battle damage is computed.",
    meta,
  };
}
