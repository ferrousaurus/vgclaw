import {
  abilitiesByKey,
  checkRegulation,
  itemsByKey,
  movesByKey,
  pokemonByKey,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import type {
  LookupKind,
  MoveCategoryFilter,
  SearchFilter,
} from "#vgclaw/lib/teams/advisor-tools/lookup-types.ts";
import { normalizeName, resolveSpecies } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

export type SearchMatch = {
  kind: LookupKind;
  canonicalName: string;
  summary: Record<string, unknown>;
};

type MatchCollectionContext = {
  nameMatches: (name: string) => boolean;
  types: string[] | undefined;
  category: MoveCategoryFilter | undefined;
  requestedTag: string | null;
  learnsMove: SearchFilter;
  abilityFilter: SearchFilter;
  matched: SearchMatch[];
};

function collectSpeciesMatches(context: MatchCollectionContext) {
  const { nameMatches, types, learnsMove, abilityFilter, requestedTag, matched } = context;
  const regulationsByAssetKey =
    requestedTag === null
      ? null
      : new Map(
          Object.entries(pokemonByKey).map(
            ([assetKey, entry]) => [assetKey, new Set(entry.regulations)] as const,
          ),
        );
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
    if (
      requestedTag !== null &&
      !(regulationsByAssetKey?.get(assetKey)?.has(requestedTag) ?? false)
    ) {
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

function collectMoveMatches(context: MatchCollectionContext) {
  const { nameMatches, types, category, requestedTag, matched } = context;
  const typeSet = types === undefined ? null : new Set(types);
  for (const [name, entry] of Object.entries(movesByKey)) {
    if (!nameMatches(name)) {
      continue;
    }
    if (typeSet !== null && !typeSet.has(entry.type)) {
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

function collectAbilityMatches(context: MatchCollectionContext) {
  const { nameMatches, requestedTag, matched } = context;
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

function collectItemMatches(context: MatchCollectionContext) {
  const { nameMatches, requestedTag, matched } = context;
  const regulationsByName =
    requestedTag === null
      ? null
      : new Map(
          Object.entries(itemsByKey).map(
            ([name, entry]) => [name, new Set(entry.regulations)] as const,
          ),
        );
  for (const [name, entry] of Object.entries(itemsByKey)) {
    if (!nameMatches(name)) {
      continue;
    }
    if (requestedTag !== null && !(regulationsByName?.get(name)?.has(requestedTag) ?? false)) {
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

export function collectSearchMatches(
  request: {
    query: string;
    kind: LookupKind | undefined;
    types: string[] | undefined;
    category: MoveCategoryFilter | undefined;
  },
  learnsMove: SearchFilter,
  abilityFilter: SearchFilter,
  requestedTag: string | null,
): SearchMatch[] {
  const matched: SearchMatch[] = [];
  const { query } = request;
  const queryLower = query.toLowerCase();
  const queryNormalized = normalizeName(query);
  const nameMatches = (value: string) =>
    query === "" ||
    value.toLowerCase().includes(queryLower) ||
    (queryNormalized !== "" && normalizeName(value).includes(queryNormalized));
  const context: MatchCollectionContext = {
    nameMatches,
    types: request.types,
    category: request.category,
    requestedTag,
    learnsMove,
    abilityFilter,
    matched,
  };
  if (request.kind === undefined || request.kind === "species") {
    collectSpeciesMatches(context);
  }
  if (request.kind === undefined || request.kind === "move") {
    collectMoveMatches(context);
  }
  if (request.kind === undefined || request.kind === "ability") {
    collectAbilityMatches(context);
  }
  if (request.kind === undefined || request.kind === "item") {
    collectItemMatches(context);
  }
  return matched;
}
