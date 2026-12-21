import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import {
  abilitiesByKey,
  checkRegulation,
  createResultMeta,
  itemsByKey,
  movesByKey,
  normalizeRegulationTag,
  pokemonByKey,
  snapshotRegulations,
  type ResultMeta,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getSharedReferenceResolver,
  normalizeName,
  resolveSpecies,
  type ReferenceResolver,
  type ResourceResolution,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { parsePokeApiResourceUrl } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import { inspectRoster } from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";
import {
  abilityImmunityCaveats,
  describeAbilityImmunity,
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupExtended,
  groupOffensive,
  isKnownType,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

export type LookupKind = "species" | "move" | "ability" | "item";
export type MoveCategoryFilter = "Physical" | "Special" | "Status";
export type LookupBattleDataInput = {
  query?: string;
  kind?: LookupKind;
  regulation?: string;
  types?: string[];
  category?: MoveCategoryFilter;
  learnsMove?: string;
  ability?: string;
  limit?: number;
};

function isSearchRequest(input: LookupBattleDataInput): boolean {
  return (
    input.query === undefined ||
    input.types !== undefined ||
    input.category !== undefined ||
    input.learnsMove !== undefined ||
    input.ability !== undefined ||
    input.limit !== undefined
  );
}

function lookupRegulationCheck(
  match: { kind: LookupKind; resolution: unknown },
  regulation: string | undefined,
) {
  if (match.kind === "species") {
    return checkRegulation(
      (match.resolution as Extract<ReturnType<typeof resolveSpecies>, { status: "ok" }>).entry
        .regulations,
      regulation,
    );
  }
  if (match.kind === "item") {
    return checkRegulation(
      (
        match.resolution as Extract<
          Awaited<ReturnType<ReferenceResolver["resolveItem"]>>,
          { status: "ok" }
        >
      ).entry.regulations,
      regulation,
    );
  }
  return checkRegulation(undefined, regulation);
}

function regulationFilterStatus(
  requestedTag: string | null,
  kind: LookupKind | undefined,
): "not_requested" | "not_recorded_for_kind" | "applied_snapshot_tags_filter" {
  if (requestedTag === null) {
    return "not_requested";
  }
  if (kind === "move" || kind === "ability") {
    return "not_recorded_for_kind";
  }
  return "applied_snapshot_tags_filter";
}

export async function lookupBattleData(
  input: LookupBattleDataInput,
  providedResolver: ReferenceResolver = getSharedReferenceResolver(),
  budgetOptions: ResolutionBudgetOptions = {},
): Promise<Record<string, unknown>> {
  const resolver = ensureBoundedReferenceResolver(providedResolver, budgetOptions);
  if (isSearchRequest(input)) {
    return searchBattleData(input, resolver);
  }

  const query = (input.query ?? "").trim();
  const baseMeta = createResultMeta(
    [
      "Lookups accept species names/Dex ids, move/ability/item names, or strict PokeAPI resource URLs; species URLs are normalized only as local slugs and never fetched.",
      "Package-backed Champions data is authoritative; unknown move/ability/item references may resolve bounded PokeAPI backup details without asserting Champions availability or learnsets.",
    ],
    [
      "Package references are not live game data; absence from the reference dataset is reported as not in the reference dataset, not universal current-game illegality.",
    ],
  );
  if (query === "") {
    return { status: "unknown_reference", query: "", reason: "empty_query", meta: baseMeta };
  }

  let kinds: LookupKind[];
  if (input.kind) {
    kinds = [input.kind];
  } else if (/^https?:\/\//i.test(query) || query.startsWith("//")) {
    const parsed = parsePokeApiResourceUrl(query);
    if (parsed) {
      kinds = [parsed.kind];
    } else if (/\/api\/v2\/(?:pokemon-species|pokemon)\//.test(query)) {
      kinds = ["species"];
    } else {
      return {
        status: "unknown_reference",
        query,
        reason: "unsupported_url_reference",
        meta: baseMeta,
      };
    }
  } else {
    kinds = ["species", "move", "ability", "item"];
  }

  const matches: {
    kind: LookupKind;
    canonicalName: string;
    editorId?: string;
    editorUrl?: string;
    entry: unknown;
    resolution: unknown;
  }[] = [];
  const failures: {
    kind: LookupKind;
    status: Exclude<ResourceResolution<unknown>["status"], "ok">;
    canonicalName?: string;
    reason: string;
  }[] = [];
  for (const kind of kinds) {
    if (kind === "species") {
      const resolution = resolveSpecies(query);
      if (resolution.status === "ok") {
        matches.push({
          kind,
          canonicalName: resolution.canonicalName,
          entry: resolution,
          resolution,
        });
      } else {
        failures.push({
          kind,
          status: resolution.status,
          ...(resolution.status === "not_in_reference_snapshot"
            ? { canonicalName: resolution.canonicalName }
            : {}),
          reason: resolution.reason,
        });
      }
      continue;
    }
    let resolution: ResourceResolution<unknown>;
    if (kind === "move") {
      resolution = await resolver.resolveMove(query);
    } else if (kind === "ability") {
      resolution = await resolver.resolveAbility(query);
    } else {
      resolution = await resolver.resolveItem(query);
    }
    if (resolution.status === "ok") {
      matches.push({
        kind,
        canonicalName: resolution.canonicalName,
        editorId: resolution.editorId,
        editorUrl: resolution.editorUrl,
        entry: resolution.entry,
        resolution,
      });
    } else {
      failures.push({
        kind,
        status: resolution.status,
        ...(resolution.status === "not_in_reference_snapshot"
          ? { canonicalName: resolution.canonicalName }
          : {}),
        reason: resolution.reason,
      });
    }
  }
  if (matches.length > 1) {
    return {
      status: "ambiguous",
      query,
      matches: matches.map((match) => ({
        kind: match.kind,
        canonicalName: match.canonicalName,
        ...(match.editorId ? { editorId: match.editorId } : {}),
        ...(match.editorUrl ? { editorUrl: match.editorUrl } : {}),
      })),
      meta: baseMeta,
    };
  }
  if (matches.length === 1) {
    const [match] = matches;
    const regulationCheck = lookupRegulationCheck(match, input.regulation);
    return {
      status: "found",
      kind: match.kind,
      canonicalName: match.canonicalName,
      regulationCheck,
      data: buildLookupDetail(match.kind, match.resolution, input.regulation),
      meta: baseMeta,
    };
  }
  const prioritized =
    failures.find((failure) => failure.status === "not_in_reference_snapshot") ??
    failures.find((failure) => failure.status === "unknown_reference") ??
    failures[0];
  if (!prioritized) {
    return { status: "unknown_reference", query, reason: "no_lookup_candidates", meta: baseMeta };
  }
  if (prioritized.status === "not_in_reference_snapshot") {
    return {
      status: "not_in_reference_snapshot",
      query,
      kind: input.kind,
      ...(prioritized.canonicalName ? { canonicalName: prioritized.canonicalName } : {}),
      reason: prioritized.reason,
      regulationCheck: checkRegulation(undefined, input.regulation),
      meta: baseMeta,
    };
  }
  if (prioritized.status === "resolution_unavailable") {
    return {
      status: "resolution_unavailable",
      query,
      kind: input.kind,
      reason: prioritized.reason,
      meta: baseMeta,
    };
  }
  return {
    status: "unknown_reference",
    query,
    kind: input.kind,
    reason: prioritized.reason,
    meta: baseMeta,
  };
}

async function searchBattleData(
  input: LookupBattleDataInput,
  resolver: ReferenceResolver,
): Promise<Record<string, unknown>> {
  const meta = createResultMeta(
    [
      "Search mode filters only the local package-backed reference dataset without network lookup; results are bounded and summaries never dump full learnsets.",
      "Known type names, move categories, learnsMove, and ability filters are validated locally before searching.",
    ],
    [
      "Search results are package reference summaries, not current-regulation legality rulings or full battle sets.",
      `At most ${20} results are returned per search.`,
    ],
  );
  const query = (input.query ?? "").trim();
  let { kind } = input;
  const { types } = input;
  const { category } = input;
  const learnsMoveInput = input.learnsMove?.trim() ?? "";
  const abilityInput = input.ability?.trim() ?? "";
  if (
    query === "" &&
    types === undefined &&
    category === undefined &&
    learnsMoveInput === "" &&
    abilityInput === ""
  ) {
    return {
      status: "invalid_input",
      reason: "empty_search",
      message: "Provide a query or at least one search filter.",
      meta,
    };
  }
  if (kind === undefined) {
    if (category !== undefined) {
      kind = "move";
    } else if (learnsMoveInput !== "" || abilityInput !== "") {
      kind = "species";
    } else if (types !== undefined) {
      return {
        status: "invalid_input",
        reason: "kind_required_for_types",
        message: "Specify kind as species or move when filtering by types.",
        meta,
      };
    }
  }
  if (types !== undefined) {
    if (types.length === 0 || types.length > 2 || types.some((type) => !isKnownType(type))) {
      return {
        status: "unknown_reference",
        reason: "unknown_type_filter",
        unknownTypes: types.filter((type) => !isKnownType(type)),
        message: "types filter must contain 1-2 known type names from the reference chart.",
        meta,
      };
    }
    if (kind !== undefined && kind !== "species" && kind !== "move") {
      return {
        status: "invalid_input",
        reason: "types_filter_kind_mismatch",
        message: "types filter applies only to species or move searches.",
        meta,
      };
    }
  }
  if (category !== undefined && kind !== "move") {
    return {
      status: "invalid_input",
      reason: "category_filter_kind_mismatch",
      message: "category filter applies only to move searches.",
      meta,
    };
  }
  if (learnsMoveInput !== "" && kind !== "species") {
    return {
      status: "invalid_input",
      reason: "learns_move_filter_kind_mismatch",
      message: "learnsMove filter applies only to species searches.",
      meta,
    };
  }
  if (abilityInput !== "" && kind !== "species") {
    return {
      status: "invalid_input",
      reason: "ability_filter_kind_mismatch",
      message: "ability filter applies only to species searches.",
      meta,
    };
  }

  let learnsMove: { input: string; canonicalName: string } | null = null;
  if (learnsMoveInput !== "") {
    const resolved = await resolver.resolveMove(learnsMoveInput);
    if (resolved.status !== "ok") {
      return {
        status:
          resolved.status === "resolution_unavailable"
            ? "resolution_unavailable"
            : "unknown_reference",
        reason: "unknown_learns_move_filter",
        filter: "learnsMove",
        reference: learnsMoveInput,
        detail: resolved.reason,
        message: `learnsMove filter "${learnsMoveInput}" could not be resolved in the package reference dataset (${resolved.reason}).`,
        meta,
      };
    }
    learnsMove = { input: learnsMoveInput, canonicalName: resolved.canonicalName };
  }
  let abilityFilter: { input: string; canonicalName: string } | null = null;
  if (abilityInput !== "") {
    const resolved = await resolver.resolveAbility(abilityInput);
    if (resolved.status !== "ok") {
      return {
        status:
          resolved.status === "resolution_unavailable"
            ? "resolution_unavailable"
            : "unknown_reference",
        reason: "unknown_ability_filter",
        filter: "ability",
        reference: abilityInput,
        detail: resolved.reason,
        message: `ability filter "${abilityInput}" could not be resolved in the package reference dataset (${resolved.reason}).`,
        meta,
      };
    }
    abilityFilter = { input: abilityInput, canonicalName: resolved.canonicalName };
  }

  let requestedTag: string | null = null;
  if (input.regulation !== undefined && input.regulation.trim() !== "") {
    requestedTag = normalizeRegulationTag(input.regulation);
    if (!snapshotRegulations.includes(requestedTag)) {
      return {
        status: "unknown_regulation",
        requestedRegulation: requestedTag,
        knownSnapshotRegulations: snapshotRegulations,
        results: [],
        resultCount: 0,
        limit: Math.max(1, Math.min(Math.trunc(input.limit ?? 10), 20)),
        truncated: false,
        message: `Regulation tag "${requestedTag}" is not recorded in the package reference dataset; cannot certify or filter search results for an unknown regulation.`,
        meta,
      };
    }
  }
  const limit = Math.max(1, Math.min(Math.trunc(input.limit ?? 10), 20));
  const queryLower = query.toLowerCase();
  const queryNormalized = normalizeName(query);
  const nameMatches = (name: string) =>
    query === "" ||
    name.toLowerCase().includes(queryLower) ||
    (queryNormalized !== "" && normalizeName(name).includes(queryNormalized));

  type Summary = Record<string, unknown>;
  const matched: { kind: LookupKind; canonicalName: string; summary: Summary }[] = [];
  const includesKind = (candidate: LookupKind) => kind === undefined || kind === candidate;

  if (includesKind("species")) {
    for (const [assetKey, entry] of Object.entries(pokemonByKey)) {
      if (!nameMatches(assetKey)) {
        continue;
      }
      if (types !== undefined && !types.every((type) => entry.types.includes(type))) {
        continue;
      }
      if (learnsMove !== null && !entry.moves.includes(learnsMove.canonicalName)) {
        continue;
      }
      if (abilityFilter !== null && !entry.abilities.includes(abilityFilter.canonicalName)) {
        continue;
      }
      if (requestedTag !== null && !(entry.regulations ?? []).includes(requestedTag)) {
        continue;
      }
      const dexId =
        resolveSpecies(assetKey).status === "ok"
          ? (resolveSpecies(assetKey) as { dexId: string }).dexId
          : assetKey;
      matched.push({
        kind: "species",
        canonicalName: assetKey,
        summary: {
          kind: "species",
          canonicalName: assetKey,
          dexId,
          types: entry.types,
          abilities: entry.abilities,
          moveCount: entry.moves.length,
          hasMega: (entry.mega ?? []).length > 0,
          snapshotTags: entry.regulations ?? [],
          regulationCheck: checkRegulation(entry.regulations, requestedTag),
        },
      });
    }
  }
  if (includesKind("move")) {
    for (const [name, entry] of Object.entries(movesByKey)) {
      if (!nameMatches(name)) {
        continue;
      }
      if (types !== undefined && !types.includes(entry.type)) {
        continue;
      }
      if (category !== undefined && entry.category !== category) {
        continue;
      }
      matched.push({
        kind: "move",
        canonicalName: name,
        summary: {
          kind: "move",
          canonicalName: name,
          type: entry.type,
          category: entry.category,
          power: entry.power,
          accuracy: entry.accuracy,
          accuracyNote:
            entry.accuracy === 101 ? "101 is the always-hits sentinel, not 101 percent." : null,
          priority: entry.priority ?? 0,
          regulationCheck: checkRegulation(undefined, requestedTag),
        },
      });
    }
  }
  if (includesKind("ability")) {
    for (const [name, entry] of Object.entries(abilitiesByKey)) {
      if (!nameMatches(name)) {
        continue;
      }
      matched.push({
        kind: "ability",
        canonicalName: name,
        summary: {
          kind: "ability",
          canonicalName: name,
          effect: entry.effect,
          damageModifier: entry.damageModifier ?? null,
          speedModifier: entry.speedModifier ?? null,
          regulationCheck: checkRegulation(undefined, requestedTag),
        },
      });
    }
  }
  if (includesKind("item")) {
    for (const [name, entry] of Object.entries(itemsByKey)) {
      if (!nameMatches(name)) {
        continue;
      }
      if (requestedTag !== null && !(entry.regulations ?? []).includes(requestedTag)) {
        continue;
      }
      matched.push({
        kind: "item",
        canonicalName: name,
        summary: {
          kind: "item",
          canonicalName: name,
          category: entry.category,
          effect: entry.effect,
          speedModifier: entry.speedModifier ?? null,
          snapshotTags: entry.regulations ?? [],
          regulationCheck: checkRegulation(entry.regulations, requestedTag),
        },
      });
    }
  }

  matched.sort((a, b) => a.canonicalName.localeCompare(b.canonicalName));
  const totalMatched = matched.length;
  const results = matched.slice(0, limit).map((entry) => entry.summary);
  return {
    status: "search_results",
    mode: "search",
    kind: kind ?? "all",
    query: query === "" ? null : query,
    filters: {
      types: types ?? null,
      category: category ?? null,
      learnsMove,
      ability: abilityFilter,
      limit,
    },
    regulationFilter: {
      requested: requestedTag,
      knownInSnapshot: requestedTag === null ? null : true,
      status: regulationFilterStatus(requestedTag, kind),
      caveat:
        requestedTag === null
          ? "No regulation filter requested; results are snapshot membership only."
          : "Known reference tags (if any) filter species/items; package data records no historical regulation tags, so membership is unknown, not valid.",
    },
    results,
    resultCount: results.length,
    totalMatched,
    limit,
    truncated: totalMatched > results.length,
    meta,
  };
}

function buildLookupDetail(
  kind: LookupKind,
  resolution: unknown,
  regulation: string | undefined,
): Record<string, unknown> {
  if (kind === "species") {
    const resolved = resolution as Extract<ReturnType<typeof resolveSpecies>, { status: "ok" }>;
    const selectedMega = resolved.isMegaForm && resolved.mega ? resolved.mega : undefined;
    return {
      kind: "species",
      assetKey: resolved.assetKey,
      canonicalName: resolved.canonicalName,
      dexId: resolved.dexId,
      isMegaForm: resolved.isMegaForm,
      referenceSource: "package",
      packageAvailability: "in_reference_dataset",
      ...(selectedMega
        ? {
            mega: {
              ...selectedMega,
              regulationCheck: checkRegulation(selectedMega.regulations, regulation),
            },
          }
        : {}),
      types: selectedMega?.types ?? resolved.entry.types,
      baseStats: selectedMega?.baseStats ?? resolved.entry.baseStats,
      abilities: resolved.entry.abilities,
      moves: resolved.entry.moves,
      baseProfile: {
        types: resolved.entry.types,
        baseStats: resolved.entry.baseStats,
        abilities: resolved.entry.abilities,
      },
      megaForms: (resolved.entry.mega ?? []).map((mega) => ({
        ...mega,
        conditional: true,
        note: "Conditional on holding the matching Mega Stone and Mega Evolving; Mega types/stats/ability are separate from the base profile.",
        regulationCheck: checkRegulation(mega.regulations, regulation),
      })),
      regulationCheck: checkRegulation(resolved.entry.regulations, regulation),
    };
  }
  if (kind === "move") {
    const resolved = resolution as Extract<
      Awaited<ReturnType<ReferenceResolver["resolveMove"]>>,
      { status: "ok" }
    >;
    return {
      kind: "move",
      canonicalName: resolved.canonicalName,
      editorId: resolved.editorId,
      editorUrl: resolved.editorUrl,
      type: resolved.entry.type,
      category: resolved.entry.category,
      power: resolved.entry.power,
      accuracy: resolved.entry.accuracy,
      accuracyNote:
        resolved.entry.accuracy === 101
          ? "101 is the always-hits sentinel, not 101 percent."
          : null,
      pp: resolved.entry.pp ?? null,
      priority: resolved.entry.priority ?? 0,
      target: resolved.entry.target ?? null,
      effect: resolved.entry.effect ?? "",
      ...(resolved.referenceSource
        ? {
            referenceSource: resolved.referenceSource,
            packageAvailability: resolved.packageAvailability ?? null,
          }
        : {}),
    };
  }
  if (kind === "ability") {
    const resolved = resolution as Extract<
      Awaited<ReturnType<ReferenceResolver["resolveAbility"]>>,
      { status: "ok" }
    >;
    return {
      kind: "ability",
      canonicalName: resolved.canonicalName,
      editorId: resolved.editorId,
      editorUrl: resolved.editorUrl,
      effect: resolved.entry.effect,
      stabModifier: resolved.entry.stabModifier ?? null,
      damageModifier: resolved.entry.damageModifier ?? null,
      damageCondition: resolved.entry.damageCondition ?? null,
      atkModifier: resolved.entry.atkModifier ?? null,
      spaModifier: resolved.entry.spaModifier ?? null,
      speedModifier: resolved.entry.speedModifier ?? null,
      abilityImmunity: describeAbilityImmunity(resolved.canonicalName),
      ...(resolved.referenceSource
        ? {
            referenceSource: resolved.referenceSource,
            packageAvailability: resolved.packageAvailability ?? null,
          }
        : {}),
    };
  }
  const resolved = resolution as Extract<
    Awaited<ReturnType<ReferenceResolver["resolveItem"]>>,
    { status: "ok" }
  >;
  return {
    kind: "item",
    canonicalName: resolved.canonicalName,
    editorId: resolved.editorId,
    editorUrl: resolved.editorUrl,
    category: resolved.entry.category,
    effect: resolved.entry.effect,
    damageModifier: resolved.entry.damageModifier ?? null,
    damageCondition: resolved.entry.damageCondition ?? null,
    speedModifier: resolved.entry.speedModifier ?? null,
    hpRestore: resolved.entry.hpRestore ?? null,
    ...(resolved.referenceSource
      ? {
          referenceSource: resolved.referenceSource,
          packageAvailability: resolved.packageAvailability ?? null,
        }
      : {}),
  };
}

export type GetTypeMatchupsInput = {
  species?: string;
  types?: string[];
  moves?: string[];
  ability?: string;
};

function emptyOffensiveGroups() {
  return {
    byType: {} as Record<string, number>,
    superEffective: [],
    resisted: [],
    immune: [],
    neutral: [],
    coverageStatus: "unknown_no_known_attack_types" as const,
  };
}

async function getRosterTypeMatchups(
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
    const speciesResolved = slot.species?.status === "ok" ? slot.species : null;
    const types = speciesResolved?.entry.types ?? [];
    let defensive: Record<string, unknown> | null = null;
    if (speciesResolved && types.length > 0) {
      const raw = getDefensiveMultipliers(types);
      defensive = {
        types,
        byType: raw.byType,
        ...groupExtended(raw.byType),
        unknownTypes: raw.unknownTypes,
      };
    }
    const conditionalMegaProfile = slot.megaForm
      ? {
          name: slot.megaForm.name,
          item: slot.megaForm.item,
          ability: slot.megaForm.ability,
          types: slot.megaForm.types,
          baseStats: slot.megaForm.baseStats,
          conditional: true,
          defensive: (() => {
            const raw = getDefensiveMultipliers(slot.megaForm.types);
            return {
              types: slot.megaForm.types,
              byType: raw.byType,
              ...groupExtended(raw.byType),
              unknownTypes: raw.unknownTypes,
            };
          })(),
          abilityImmunities:
            describeAbilityImmunity(slot.megaForm.ability).immuneTypes.length > 0
              ? [describeAbilityImmunity(slot.megaForm.ability)]
              : [],
          note: "Conditional on holding the matching Mega Stone and Mega Evolving; not mixed into the base member defensive profile.",
        }
      : null;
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
    let moveCoverage: Record<string, unknown>;
    if (memberMoveTypes.size > 0) {
      const offense = getOffensiveMultipliers([...memberMoveTypes]);
      moveCoverage = {
        moveTypes: [...memberMoveTypes],
        byType: offense.byType,
        ...groupOffensive(offense.byType),
        coverageStatus: "computed_from_confirmed_damaging_moves",
        note: "Coverage uses only confirmed damaging move types; it is not a damage calculation.",
      };
    } else {
      moveCoverage = {
        moveTypes: [],
        ...emptyOffensiveGroups(),
        coverageStatus: "unknown_no_resolved_damaging_moves",
        note: "No confirmed resolved damaging moves; offensive coverage is unknown rather than neutral.",
      };
    }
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
    members.push({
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
      moveCoverage,
      unknowns: slot.issues.filter(
        (issue) => issue.severity === "unknown" || issue.severity === "incomplete",
      ),
    });
  }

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
  const teamDefensiveWeaknessCounts = [...weaknessCounts.entries()]
    .map(([type, slots]) => ({ type, count: slots.length, slots }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  let confirmedMoveCoverage: Record<string, unknown>;
  if (allMoveTypes.size > 0) {
    const offense = getOffensiveMultipliers([...allMoveTypes]);
    confirmedMoveCoverage = {
      moveTypes: [...allMoveTypes],
      byType: offense.byType,
      ...groupOffensive(offense.byType),
      coverageStatus: "computed_from_confirmed_damaging_move_types",
      note: "Team coverage uses only confirmed damaging move types; it is not a damage calculation.",
    };
  } else {
    confirmedMoveCoverage = {
      moveTypes: [],
      ...emptyOffensiveGroups(),
      note: "No confirmed resolved damaging moves on populated members; offensive coverage is unknown.",
    };
  }

  return {
    status: "ok",
    mode: "team_roster",
    populatedSlots: inspection.populatedSlots,
    emptySlots: inspection.slots.filter((slot) => slot.empty).map((slot) => slot.slot),
    members,
    teamDefensiveWeaknessCounts,
    confirmedMoveCoverage,
    abilityImmunityCaveats,
    unknownReferences,
    note:
      inspection.populatedSlots.length === 0
        ? "The bound roster has no populated members; no team matchup profile is available."
        : "Team matchup profile uses confirmed bound roster types, abilities, and confirmed damaging moves; no battle damage is computed.",
    meta,
  };
}

export async function getTypeMatchups(
  input: GetTypeMatchupsInput,
  providedResolver: ReferenceResolver = getSharedReferenceResolver(),
  boundRoster?: Roster,
  budgetOptions: ResolutionBudgetOptions = {},
): Promise<Record<string, unknown>> {
  const resolver = ensureBoundedReferenceResolver(providedResolver, budgetOptions);
  const meta = createResultMeta(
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

  const hasSpecies = input.species !== undefined && input.species.trim() !== "";
  const hasTypes = input.types !== undefined && input.types.length > 0;
  if (!hasSpecies && !hasTypes) {
    if (boundRoster !== undefined && input.moves === undefined && input.ability === undefined) {
      return getRosterTypeMatchups(boundRoster, resolver, meta);
    }
    return {
      status: "invalid_input",
      message:
        "Provide exactly one of species or a non-empty types array (1-2 type names), or call with no arguments for the bound team profile.",
      meta,
    };
  }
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

  let subject: Record<string, unknown>;
  let defendingTypes: string[];
  let speciesAbilityNames: string[] = [];
  if (hasSpecies) {
    const species = resolveSpecies(input.species ?? "");
    if (species.status !== "ok") {
      return {
        status: species.status,
        query: input.species,
        reason: species.reason,
        ...(species.status === "not_in_reference_snapshot" && species.canonicalName
          ? { canonicalName: species.canonicalName }
          : {}),
        meta,
      };
    }
    const mega = species.isMegaForm ? species.mega : undefined;
    speciesAbilityNames = mega ? [mega.ability] : species.entry.abilities;
    defendingTypes = mega?.types ?? species.entry.types;
    subject = {
      kind: "species",
      species: species.canonicalName,
      assetKey: species.assetKey,
      types: defendingTypes,
      ...(mega ? { megaAbility: mega.ability, megaName: mega.name } : {}),
    };
  } else {
    defendingTypes = input.types ?? [];
    subject = { kind: "types", types: defendingTypes };
  }

  const defensiveRaw = getDefensiveMultipliers(defendingTypes);
  const defensiveGroups = groupExtended(defensiveRaw.byType);
  const stabRaw = getOffensiveMultipliers(defendingTypes);
  const stabGroups = groupOffensive(stabRaw.byType);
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

  const moveProfiles: Record<string, unknown>[] = [];
  const resolvedMoveTypes = new Set<string>();
  for (const [index, moveRef] of (input.moves ?? []).entries()) {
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
  let combinedMoveCoverage: Record<string, unknown> | undefined;
  if (input.moves !== undefined) {
    if (resolvedMoveTypes.size > 0) {
      const coverageRaw = getOffensiveMultipliers([...resolvedMoveTypes]);
      combinedMoveCoverage = {
        moveTypes: [...resolvedMoveTypes],
        byType: coverageRaw.byType,
        ...groupOffensive(coverageRaw.byType),
        coverageStatus: coverageRaw.coverageStatus,
        note: "Combined coverage is the best multiplier across resolved damaging move types; it is not a damage calculation. Status moves are excluded.",
      };
    } else {
      combinedMoveCoverage = {
        moveTypes: [],
        ...emptyOffensiveGroups(),
        coverageStatus: "unknown_no_known_attack_types",
        note: "No resolved known damaging move types; combined coverage is unknown rather than neutral. Status moves are excluded.",
      };
    }
  }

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
