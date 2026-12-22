import {
  checkRegulation,
  createResultMeta,
  type ResultMeta,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  buildLookupDetail,
  lookupRegulationCheck,
} from "#vgclaw/lib/teams/advisor-tools/lookup-detail.ts";
import { runSearchBattleData } from "#vgclaw/lib/teams/advisor-tools/lookup-search.ts";
import type {
  LookupBattleDataInput,
  LookupKind,
} from "#vgclaw/lib/teams/advisor-tools/lookup-types.ts";
import {
  getSharedReferenceResolver,
  resolveSpecies,
  type ReferenceResolver,
  type ResourceResolution,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { parsePokeApiResourceUrl } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";

type LookupMatch = {
  kind: LookupKind;
  canonicalName: string;
  editorId?: string;
  editorUrl?: string;
  entry: unknown;
  resolution: unknown;
};

type LookupFailure = {
  kind: LookupKind;
  status: Exclude<ResourceResolution<unknown>["status"], "ok">;
  canonicalName?: string;
  reason: string;
};

const EXACT_QUERY_FILTER_FIELDS = ["types", "category", "learnsMove", "ability", "limit"] as const;

function findExactQueryFilterConflicts(input: LookupBattleDataInput): string[] {
  const conflicts: string[] = [];
  for (const field of EXACT_QUERY_FILTER_FIELDS) {
    if (input[field] !== undefined) {
      conflicts.push(field);
    }
  }
  return conflicts;
}

function buildLookupBaseMeta() {
  return createResultMeta(
    [
      "Lookups accept species names/Dex ids, move/ability/item names, or strict PokeAPI resource URLs; species URLs are normalized only as local slugs and never fetched.",
      "Package-backed Champions data is authoritative; unknown move/ability/item references may resolve bounded PokeAPI backup details without asserting Champions availability or learnsets.",
    ],
    [
      "Package references are not live game data; absence from the reference dataset is reported as not in the reference dataset, not universal current-game illegality.",
    ],
  );
}

function resolveLookupKinds(
  input: LookupBattleDataInput,
  query: string,
  baseMeta: ResultMeta,
): { kinds: LookupKind[] } | { response: Record<string, unknown> } {
  if (input.kind) {
    return { kinds: [input.kind] };
  }
  if (/^https?:\/\//i.test(query) || query.startsWith("//")) {
    const parsed = parsePokeApiResourceUrl(query);
    if (parsed) {
      return { kinds: [parsed.kind] };
    }
    if (/\/api\/v2\/(?:pokemon-species|pokemon)\//.test(query)) {
      return { kinds: ["species"] };
    }
    return {
      response: {
        status: "unknown_reference",
        mode: "lookup",
        query,
        reason: "unsupported_url_reference",
        meta: baseMeta,
      },
    };
  }
  return { kinds: ["species", "move", "ability", "item"] };
}

function resolveNonSpeciesKind(
  kind: LookupKind,
  query: string,
  resolver: ReferenceResolver,
): Promise<ResourceResolution<unknown>> {
  if (kind === "move") {
    return resolver.resolveMove(query);
  }
  if (kind === "ability") {
    return resolver.resolveAbility(query);
  }
  return resolver.resolveItem(query);
}

async function collectLookupMatches(
  kinds: LookupKind[],
  query: string,
  resolver: ReferenceResolver,
): Promise<{ matches: LookupMatch[]; failures: LookupFailure[] }> {
  const matches: LookupMatch[] = [];
  const failures: LookupFailure[] = [];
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
    // react-doctor-disable-next-line react-doctor/async-await-in-loop -- candidate kinds resolve one at a time in fixed priority order so the shared bounded resolver spends its deadline budget deterministically instead of queueing every kind up front
    const resolution = await resolveNonSpeciesKind(kind, query, resolver);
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
  return { matches, failures };
}

function buildAmbiguousResponse(
  matches: LookupMatch[],
  query: string,
  baseMeta: ResultMeta,
): Record<string, unknown> {
  return {
    status: "ambiguous",
    mode: "lookup",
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

function buildLookupSingleMatchResponse(
  match: LookupMatch,
  baseMeta: ResultMeta,
  regulation: string | undefined,
): Record<string, unknown> {
  const regulationCheck = lookupRegulationCheck(match, regulation);
  return {
    status: "found",
    mode: "lookup",
    kind: match.kind,
    canonicalName: match.canonicalName,
    regulationCheck,
    data: buildLookupDetail(match.kind, match.resolution, regulation),
    meta: baseMeta,
  };
}

function buildNoMatchResponse(
  failures: LookupFailure[],
  input: LookupBattleDataInput,
  query: string,
  baseMeta: ResultMeta,
): Record<string, unknown> {
  const prioritized =
    failures.find((failure) => failure.status === "not_in_reference_snapshot") ??
    failures.find((failure) => failure.status === "unknown_reference") ??
    failures[0];
  if (!prioritized) {
    return {
      status: "unknown_reference",
      mode: "lookup",
      query,
      reason: "no_lookup_candidates",
      meta: baseMeta,
    };
  }
  if (prioritized.status === "not_in_reference_snapshot") {
    return {
      status: "not_in_reference_snapshot",
      mode: "lookup",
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
      mode: "lookup",
      query,
      kind: input.kind,
      reason: prioritized.reason,
      meta: baseMeta,
    };
  }
  return {
    status: "unknown_reference",
    mode: "lookup",
    query,
    kind: input.kind,
    reason: prioritized.reason,
    meta: baseMeta,
  };
}

export async function lookupBattleData(
  input: LookupBattleDataInput,
  providedResolver: ReferenceResolver = getSharedReferenceResolver(),
  budgetOptions: ResolutionBudgetOptions = {},
): Promise<Record<string, unknown>> {
  const resolver = ensureBoundedReferenceResolver(providedResolver, budgetOptions);
  if (input.query === undefined) {
    return runSearchBattleData(input, resolver);
  }

  const baseMeta = buildLookupBaseMeta();
  const conflictingFilters = findExactQueryFilterConflicts(input);
  if (conflictingFilters.length > 0) {
    return {
      status: "invalid_input",
      reason: "filters_with_exact_query",
      message: `Exact lookup with a query does not accept search filters (${conflictingFilters.join(", ")}). Remove them to keep the lookup exact, or omit query to run a search.`,
      meta: baseMeta,
    };
  }
  const query = (input.query ?? "").trim();
  if (query === "") {
    return {
      status: "unknown_reference",
      mode: "lookup",
      query: "",
      reason: "empty_query",
      meta: baseMeta,
    };
  }

  const kindsResult = resolveLookupKinds(input, query, baseMeta);
  if ("response" in kindsResult) {
    return kindsResult.response;
  }
  const { matches, failures } = await collectLookupMatches(kindsResult.kinds, query, resolver);
  if (matches.length > 1) {
    return buildAmbiguousResponse(matches, query, baseMeta);
  }
  if (matches.length === 1) {
    const [match] = matches;
    return buildLookupSingleMatchResponse(match, baseMeta, input.regulation);
  }
  return buildNoMatchResponse(failures, input, query, baseMeta);
}
