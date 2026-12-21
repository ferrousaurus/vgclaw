import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { createResultMeta } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  emptyOffensiveGroups,
  runRosterTypeMatchups,
} from "#vgclaw/lib/teams/advisor-tools/lookup-roster-matchups.ts";
import type { GetTypeMatchupsInput } from "#vgclaw/lib/teams/advisor-tools/lookup-types.ts";
import {
  getSharedReferenceResolver,
  resolveSpecies,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  abilityImmunityCaveats,
  describeAbilityImmunity,
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupExtended,
  groupOffensive,
  isKnownType,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

function buildTypeMatchupMeta() {
  return createResultMeta(
    [
      ...abilityImmunityCaveats,
      "Defensive matchups multiply type-chart entries for each defending type; missing chart entries default to neutral 1x.",
    ],
    [
      "Ability immunities are listed separately and are not multiplied into the type-chart matchup values.",
      "Move offensive profiles only use resolved reference move types; unresolved references are listed explicitly.",
      "With no species/types arguments, the tool analyzes the server-bound current roster instead of accepting model-provided roster input.",
    ],
  );
}

function validateSpecificInput(
  input: GetTypeMatchupsInput,
  hasSpecies: boolean,
  hasTypes: boolean,
  meta: ReturnType<typeof buildTypeMatchupMeta>,
): Record<string, unknown> | null {
  if (hasSpecies === hasTypes) {
    return {
      status: "invalid_input",
      message: "Provide exactly one of species or a non-empty types array (1-2 type names).",
      meta,
    };
  }
  if (
    input.types !== undefined &&
    (input.types.length > 2 || input.types.some((type) => !isKnownType(type)))
  ) {
    return {
      status: "unknown_reference",
      message: "types must contain 1-2 known type names from the reference chart.",
      unknownTypes: (input.types ?? []).filter((type) => !isKnownType(type)),
      meta,
    };
  }
  if (input.moves !== undefined && input.moves.length > 8) {
    return {
      status: "invalid_input",
      message: "Provide at most 8 moves for per-move offensive profiles.",
      meta,
    };
  }
  return null;
}

function buildTypeMatchupSubject(
  input: GetTypeMatchupsInput,
  meta: ReturnType<typeof buildTypeMatchupMeta>,
):
  | {
      subject: Record<string, unknown>;
      defendingTypes: string[];
      speciesAbilityNames: string[];
    }
  | { response: Record<string, unknown> } {
  const hasSpecies = input.species !== undefined && input.species.trim() !== "";
  if (hasSpecies) {
    const species = resolveSpecies(input.species ?? "");
    if (species.status !== "ok") {
      return {
        response: {
          status: species.status,
          query: input.species,
          reason: species.reason,
          ...(species.status === "not_in_reference_snapshot" && species.canonicalName
            ? { canonicalName: species.canonicalName }
            : {}),
          meta,
        },
      };
    }
    const mega = species.isMegaForm ? species.mega : undefined;
    const speciesAbilityNames = mega ? [mega.ability] : species.entry.abilities;
    const defendingTypes = mega?.types ?? species.entry.types;
    const subject = {
      kind: "species",
      species: species.canonicalName,
      assetKey: species.assetKey,
      types: defendingTypes,
      ...(mega ? { megaAbility: mega.ability, megaName: mega.name } : {}),
    };
    return { subject, defendingTypes, speciesAbilityNames };
  }
  const defendingTypes = input.types ?? [];
  return {
    subject: { kind: "types", types: defendingTypes },
    defendingTypes,
    speciesAbilityNames: [],
  };
}

async function resolveTypeMatchupAbilityImmunities(
  input: GetTypeMatchupsInput,
  hasSpecies: boolean,
  speciesAbilityNames: string[],
  resolver: ReferenceResolver,
) {
  const unknownReferences: {
    field: string;
    reference: string;
    status: string;
    reason?: string;
  }[] = [];
  const abilityImmunities: ReturnType<typeof describeAbilityImmunity>[] = [];
  if (input.ability !== undefined && input.ability.trim() !== "") {
    const abilityRes = await resolver.resolveAbility(input.ability);
    if (abilityRes.status === "ok") {
      abilityImmunities.push(describeAbilityImmunity(abilityRes.canonicalName));
    } else {
      unknownReferences.push({
        field: "ability",
        reference: input.ability,
        status: abilityRes.status,
        reason: abilityRes.reason,
      });
    }
  } else if (hasSpecies) {
    for (const abilityName of speciesAbilityNames) {
      abilityImmunities.push(describeAbilityImmunity(abilityName));
    }
  }
  return { abilityImmunities, unknownReferences };
}

async function collectMoveProfiles(
  input: GetTypeMatchupsInput,
  resolver: ReferenceResolver,
  unknownReferences: {
    field: string;
    reference: string;
    status: string;
    reason?: string;
  }[],
) {
  const moveProfiles: Record<string, unknown>[] = [];
  const resolvedMoveTypes = new Set<string>();
  for (const [index, moveRef] of (input.moves ?? []).entries()) {
    // react-doctor-disable-next-line react-doctor/async-await-in-loop -- move references resolve one at a time in request order so the shared bounded resolver paces work against the deadline and unknownReferences/moveProfiles stay index-ordered
    const moveRes = await resolver.resolveMove(moveRef);
    if (moveRes.status !== "ok") {
      unknownReferences.push({
        field: `moves[${index}]`,
        reference: moveRef,
        status: moveRes.status,
        reason: moveRes.reason,
      });
      continue;
    }
    if (!isKnownType(moveRes.entry.type)) {
      unknownReferences.push({
        field: `moves[${index}]`,
        reference: moveRes.canonicalName,
        status: "unknown_move_type",
      });
      continue;
    }
    if (moveRes.entry.category === "Status") {
      moveProfiles.push({
        reference: moveRef,
        canonicalName: moveRes.canonicalName,
        type: moveRes.entry.type,
        category: moveRes.entry.category,
        power: moveRes.entry.power,
        damaging: false,
        byType: {},
        groups: { superEffective: [], resisted: [], immune: [], neutral: [] },
        coverageStatus: "not_applicable_status_move",
        note: "Status moves do not contribute damaging offensive coverage.",
      });
      continue;
    }
    resolvedMoveTypes.add(moveRes.entry.type);
    const offenseRaw = getOffensiveMultipliers([moveRes.entry.type]);
    const groups = groupOffensive(offenseRaw.byType);
    moveProfiles.push({
      reference: moveRef,
      canonicalName: moveRes.canonicalName,
      type: moveRes.entry.type,
      category: moveRes.entry.category,
      power: moveRes.entry.power,
      damaging: true,
      byType: offenseRaw.byType,
      groups,
      coverageStatus: offenseRaw.coverageStatus,
    });
  }
  return { moveProfiles, resolvedMoveTypes };
}

function buildCombinedMoveCoverage(
  input: GetTypeMatchupsInput,
  resolvedMoveTypes: Set<string>,
): Record<string, unknown> | undefined {
  if (input.moves === undefined) {
    return undefined;
  }
  if (resolvedMoveTypes.size > 0) {
    const coverageRaw = getOffensiveMultipliers([...resolvedMoveTypes]);
    return {
      moveTypes: [...resolvedMoveTypes],
      byType: coverageRaw.byType,
      ...groupOffensive(coverageRaw.byType),
      coverageStatus: coverageRaw.coverageStatus,
      note: "Combined coverage is the best multiplier across resolved damaging move types; it is not a damage calculation. Status moves are excluded.",
    };
  }
  return {
    moveTypes: [],
    ...emptyOffensiveGroups(),
    coverageStatus: "unknown_no_known_attack_types",
    note: "No resolved known damaging move types; combined coverage is unknown rather than neutral. Status moves are excluded.",
  };
}

export async function getTypeMatchups(
  input: GetTypeMatchupsInput,
  providedResolver: ReferenceResolver = getSharedReferenceResolver(),
  boundRoster?: Roster,
  budgetOptions: ResolutionBudgetOptions = {},
): Promise<Record<string, unknown>> {
  const resolver = ensureBoundedReferenceResolver(providedResolver, budgetOptions);
  const meta = buildTypeMatchupMeta();
  const hasSpecies = input.species !== undefined && input.species.trim() !== "";
  const hasTypes = input.types !== undefined && input.types.length > 0;
  if (!hasSpecies && !hasTypes) {
    if (boundRoster !== undefined && input.moves === undefined && input.ability === undefined) {
      return runRosterTypeMatchups(boundRoster, resolver, meta);
    }
    return {
      status: "invalid_input",
      message:
        "Provide exactly one of species or a non-empty types array (1-2 type names), or call with no arguments for the bound team profile.",
      meta,
    };
  }
  const validationError = validateSpecificInput(input, hasSpecies, hasTypes, meta);
  if (validationError !== null) {
    return validationError;
  }
  const subjectResult = buildTypeMatchupSubject(input, meta);
  if ("response" in subjectResult) {
    return subjectResult.response;
  }
  const { subject, defendingTypes, speciesAbilityNames } = subjectResult;
  const defensiveRaw = getDefensiveMultipliers(defendingTypes);
  const defensiveGroups = groupExtended(defensiveRaw.byType);
  const stabRaw = getOffensiveMultipliers(defendingTypes);
  const stabGroups = groupOffensive(stabRaw.byType);
  const { abilityImmunities, unknownReferences } = await resolveTypeMatchupAbilityImmunities(
    input,
    hasSpecies,
    speciesAbilityNames,
    resolver,
  );
  const { moveProfiles, resolvedMoveTypes } = await collectMoveProfiles(
    input,
    resolver,
    unknownReferences,
  );
  const combinedMoveCoverage = buildCombinedMoveCoverage(input, resolvedMoveTypes);
  return {
    status: "ok",
    mode: "specific",
    subject,
    defensive: {
      types: defendingTypes,
      byType: defensiveRaw.byType,
      ...defensiveGroups,
      unknownTypes: defensiveRaw.unknownTypes,
    },
    stabOffense: {
      types: defendingTypes,
      byType: stabRaw.byType,
      ...stabGroups,
      coverageStatus: stabRaw.coverageStatus,
    },
    ...(input.moves === undefined ? {} : { moves: moveProfiles, combinedMoveCoverage }),
    abilityImmunities,
    abilityImmunityCaveats,
    unknownReferences,
    meta,
  };
}
