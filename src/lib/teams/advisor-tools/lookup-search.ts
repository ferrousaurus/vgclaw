import {
  createResultMeta,
  normalizeRegulationTag,
  snapshotRegulations,
  type ResultMeta,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { regulationFilterStatus } from "#vgclaw/lib/teams/advisor-tools/lookup-detail.ts";
import {
  collectSearchMatches,
  type SearchMatch,
} from "#vgclaw/lib/teams/advisor-tools/lookup-search-collectors.ts";
import type {
  LookupBattleDataInput,
  LookupKind,
  MoveCategoryFilter,
  SearchFilter,
} from "#vgclaw/lib/teams/advisor-tools/lookup-types.ts";
import type { ReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { isKnownType } from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

type SearchRequest = {
  query: string;
  kind: LookupKind | undefined;
  types: string[] | undefined;
  category: MoveCategoryFilter | undefined;
  learnsMoveInput: string;
  abilityInput: string;
  meta: ResultMeta;
};

function buildSearchMeta() {
  return createResultMeta(
    [
      "Search mode filters only the local package-backed reference dataset without network lookup; results are bounded and summaries never dump full learnsets.",
      "Known type names, move categories, learnsMove, and ability filters are validated locally before searching.",
    ],
    [
      "Search results are package reference summaries, not current-regulation legality rulings or full battle sets.",
      `At most ${20} results are returned per search.`,
    ],
  );
}

function parseSearchRequest(
  input: LookupBattleDataInput,
  meta: ResultMeta,
): { request: SearchRequest } | { response: Record<string, unknown> } {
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
      response: {
        status: "invalid_input",
        reason: "empty_search",
        message: "Provide a query or at least one search filter.",
        meta,
      },
    };
  }
  if (kind === undefined) {
    if (category !== undefined) {
      kind = "move";
    } else if (learnsMoveInput !== "" || abilityInput !== "") {
      kind = "species";
    } else if (types !== undefined) {
      return {
        response: {
          status: "invalid_input",
          reason: "kind_required_for_types",
          message: "Specify kind as species or move when filtering by types.",
          meta,
        },
      };
    }
  }
  return {
    request: { query, kind, types, category, learnsMoveInput, abilityInput, meta },
  };
}

function validateSearchFilters(request: SearchRequest): Record<string, unknown> | null {
  const { types, category, kind, learnsMoveInput, abilityInput, meta } = request;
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
  return null;
}

async function resolveSearchLearnMoveFilter(
  request: SearchRequest,
  resolver: ReferenceResolver,
): Promise<{ filter: SearchFilter } | { response: Record<string, unknown> }> {
  if (request.learnsMoveInput === "") {
    return { filter: null };
  }
  const resolved = await resolver.resolveMove(request.learnsMoveInput);
  if (resolved.status !== "ok") {
    return {
      response: {
        status:
          resolved.status === "resolution_unavailable"
            ? "resolution_unavailable"
            : "unknown_reference",
        reason: "unknown_learns_move_filter",
        filter: "learnsMove",
        reference: request.learnsMoveInput,
        detail: resolved.reason,
        message: `learnsMove filter "${request.learnsMoveInput}" could not be resolved in the package reference dataset (${resolved.reason}).`,
        meta: request.meta,
      },
    };
  }
  return { filter: { input: request.learnsMoveInput, canonicalName: resolved.canonicalName } };
}

async function resolveSearchAbilityFilter(
  request: SearchRequest,
  resolver: ReferenceResolver,
): Promise<{ filter: SearchFilter } | { response: Record<string, unknown> }> {
  if (request.abilityInput === "") {
    return { filter: null };
  }
  const resolved = await resolver.resolveAbility(request.abilityInput);
  if (resolved.status !== "ok") {
    return {
      response: {
        status:
          resolved.status === "resolution_unavailable"
            ? "resolution_unavailable"
            : "unknown_reference",
        reason: "unknown_ability_filter",
        filter: "ability",
        reference: request.abilityInput,
        detail: resolved.reason,
        message: `ability filter "${request.abilityInput}" could not be resolved in the package reference dataset (${resolved.reason}).`,
        meta: request.meta,
      },
    };
  }
  return { filter: { input: request.abilityInput, canonicalName: resolved.canonicalName } };
}

function resolveSearchRegulation(
  input: LookupBattleDataInput,
  meta: ResultMeta,
): { requestedTag: string | null; limit: number } | { response: Record<string, unknown> } {
  let requestedTag: string | null = null;
  if (input.regulation !== undefined && input.regulation.trim() !== "") {
    requestedTag = normalizeRegulationTag(input.regulation);
    if (!snapshotRegulations.includes(requestedTag)) {
      return {
        response: {
          status: "unknown_regulation",
          requestedRegulation: requestedTag,
          knownSnapshotRegulations: snapshotRegulations,
          results: [],
          resultCount: 0,
          limit: Math.max(1, Math.min(Math.trunc(input.limit ?? 10), 20)),
          truncated: false,
          message: `Regulation tag "${requestedTag}" is not recorded in the package reference dataset; cannot certify or filter search results for an unknown regulation.`,
          meta,
        },
      };
    }
  }
  const limit = Math.max(1, Math.min(Math.trunc(input.limit ?? 10), 20));
  return { requestedTag, limit };
}

type SearchResponseInput = {
  request: SearchRequest;
  learnsMove: SearchFilter;
  abilityFilter: SearchFilter;
  requestedTag: string | null;
  limit: number;
  matched: SearchMatch[];
};

function buildSearchResponse({
  request,
  learnsMove,
  abilityFilter,
  requestedTag,
  limit,
  matched,
}: SearchResponseInput): Record<string, unknown> {
  matched.sort((a, b) => a.canonicalName.localeCompare(b.canonicalName));
  const totalMatched = matched.length;
  const results = matched.slice(0, limit).map((entry) => entry.summary);
  return {
    status: "search_results",
    mode: "search",
    kind: request.kind ?? "all",
    query: request.query === "" ? null : request.query,
    filters: {
      types: request.types ?? null,
      category: request.category ?? null,
      learnsMove,
      ability: abilityFilter,
      limit,
    },
    regulationFilter: {
      requested: requestedTag,
      knownInSnapshot: requestedTag === null ? null : true,
      status: regulationFilterStatus(requestedTag, request.kind),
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
    meta: request.meta,
  };
}

export async function runSearchBattleData(
  input: LookupBattleDataInput,
  resolver: ReferenceResolver,
): Promise<Record<string, unknown>> {
  const meta = buildSearchMeta();
  const parsed = parseSearchRequest(input, meta);
  if ("response" in parsed) {
    return parsed.response;
  }
  const { request } = parsed;
  const validationError = validateSearchFilters(request);
  if (validationError !== null) {
    return validationError;
  }
  const learnResolved = await resolveSearchLearnMoveFilter(request, resolver);
  if ("response" in learnResolved) {
    return learnResolved.response;
  }
  const abilityResolved = await resolveSearchAbilityFilter(request, resolver);
  if ("response" in abilityResolved) {
    return abilityResolved.response;
  }
  const regulation = resolveSearchRegulation(input, meta);
  if ("response" in regulation) {
    return regulation.response;
  }
  const matched = collectSearchMatches(
    request,
    learnResolved.filter,
    abilityResolved.filter,
    regulation.requestedTag,
  );
  return buildSearchResponse({
    request,
    learnsMove: learnResolved.filter,
    abilityFilter: abilityResolved.filter,
    requestedTag: regulation.requestedTag,
    limit: regulation.limit,
    matched,
  });
}
