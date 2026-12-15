import { Dex } from "@pkmn/dex";
import {
  abilitiesByKey,
  itemsByKey,
  movesByKey,
  pokemonByKey,
  type AbilityEntry,
  type ItemEntry,
  type MegaEntry,
  type MoveEntry,
  type PokemonEntry,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  canonicalPokeApiUrl,
  createDefaultPokeApiResolver,
  parsePokeApiResourceUrl,
  type PokeApiLookupResult,
  type PokeApiResourceKind,
  type PokeApiResourceResolver,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";

export const dex = Dex.forGen(9);

export type SpeciesResolution =
  | {
      status: "ok";
      input: string;
      assetKey: string;
      canonicalName: string;
      dexId: string;
      dexName: string;
      entry: PokemonEntry;
      isMegaForm: boolean;
      mega?: MegaEntry;
      megaName?: string;
    }
  | {
      status: "not_in_reference_snapshot";
      input: string;
      canonicalName?: string;
      dexId?: string;
      reason: string;
    }
  | { status: "unknown_reference"; input: string; reason: string };

export type ResourceResolution<T> =
  | {
      status: "ok";
      kind: PokeApiResourceKind;
      input: string;
      canonicalName: string;
      assetKey: string;
      editorId: string;
      editorUrl: string;
      entry: T;
    }
  | {
      status: "not_in_reference_snapshot";
      kind: PokeApiResourceKind;
      input: string;
      canonicalName?: string;
      reason: string;
    }
  | { status: "unknown_reference"; kind: PokeApiResourceKind; input: string; reason: string }
  | { status: "resolution_unavailable"; kind: PokeApiResourceKind; input: string; reason: string };

export type NatureResolution =
  | { status: "ok"; input: string; id: string; name: string }
  | { status: "unknown_reference"; input: string; reason: string };

type LocalAssetMatch = { assetKey: string; canonicalName: string };

export function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function derivePokeApiSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/['.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function resolveCanonicalEditorId(
  canonicalName: string,
  dexLookup: (value: string) => { exists: boolean; name: string; id: string },
): string {
  const entry = dexLookup(canonicalName);
  return entry.exists ? entry.id : normalizeName(canonicalName);
}

function buildAssetIndex(assetMap: Record<string, unknown>): Map<string, LocalAssetMatch> {
  const index = new Map<string, LocalAssetMatch>();
  for (const assetKey of Object.keys(assetMap)) {
    index.set(normalizeName(assetKey), { assetKey, canonicalName: assetKey });
  }
  return index;
}

const moveIndex = buildAssetIndex(movesByKey);
const abilityIndex = buildAssetIndex(abilitiesByKey);
const itemIndex = buildAssetIndex(itemsByKey);

export function lookupDexSpecies(value: string) {
  const direct = dex.species.get(value);
  if (direct.exists) return direct;
  if (value.includes("-")) {
    const [base, suffix] = value.split("-");
    if (base !== undefined && suffix !== undefined && suffix.length > 0) {
      const shortened = dex.species.get(`${base}-${suffix.slice(0, 1)}`);
      if (shortened.exists) return shortened;
    }
  }
  return direct;
}

export function normalizedBaseSpeciesKey(assetKey: string): string {
  const species = lookupDexSpecies(assetKey);
  if (species.exists) {
    const baseName = species.baseSpecies ?? species.name;
    const base = dex.species.get(baseName);
    return normalizeName(base.exists ? base.id : baseName);
  }
  const fallbackBase = assetKey.split("-")[0] ?? assetKey;
  return normalizeName(fallbackBase);
}

type SpeciesIndexEntry = {
  assetKey: string;
  canonicalName: string;
  isMegaForm: boolean;
  dexId: string;
  dexName: string;
  megaName?: string;
};
const speciesIndex = new Map<string, SpeciesIndexEntry>();
for (const assetKey of Object.keys(pokemonByKey)) {
  const species = lookupDexSpecies(assetKey);
  const dexId = species.exists ? species.id : normalizeName(assetKey);
  const dexName = species.exists ? species.name : assetKey;
  const match: SpeciesIndexEntry = {
    assetKey,
    canonicalName: assetKey,
    isMegaForm: false,
    dexId,
    dexName,
  };
  speciesIndex.set(normalizeName(assetKey), match);
  speciesIndex.set(normalizeName(dexId), match);
  speciesIndex.set(normalizeName(dexName), match);
}
for (const [assetKey, entry] of Object.entries(pokemonByKey)) {
  for (const mega of entry.mega ?? []) {
    const dexMega = dex.species.get(mega.name);
    const dexId = dexMega.exists ? dexMega.id : normalizeName(mega.name);
    const dexName = dexMega.exists ? dexMega.name : mega.name;
    const match: SpeciesIndexEntry = {
      assetKey,
      canonicalName: mega.name,
      isMegaForm: true,
      dexId,
      dexName,
      megaName: mega.name,
    };
    speciesIndex.set(normalizeName(mega.name), match);
    speciesIndex.set(normalizeName(dexId), match);
    speciesIndex.set(normalizeName(dexName), match);
  }
}

function safeInput(input: string): string {
  return input.length > 200 ? `${input.slice(0, 200)}…` : input;
}

export function resolveSpecies(input: string): SpeciesResolution {
  const trimmed = input.trim();
  if (trimmed === "") return { status: "unknown_reference", input: "", reason: "empty_reference" };

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || trimmed.startsWith("//")) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return { status: "unknown_reference", input: safeInput(trimmed), reason: "malformed_url" };
    }
    const pathMatch = /^\/api\/v2\/(?:pokemon-species|pokemon)\/([a-z0-9-]+)\/?$/.exec(
      url.pathname,
    );
    if (
      url.protocol !== "https:" ||
      url.hostname !== "pokeapi.co" ||
      url.port !== "" ||
      url.username !== "" ||
      url.password !== "" ||
      url.search !== "" ||
      url.hash !== "" ||
      pathMatch === null ||
      /^\d+$/.test(pathMatch[1])
    ) {
      return {
        status: "unknown_reference",
        input: safeInput(trimmed),
        reason: "unsupported_species_url",
      };
    }
    return resolveSpecies(pathMatch[1]);
  }

  const match = speciesIndex.get(normalizeName(trimmed));
  if (match !== undefined) {
    const entry = pokemonByKey[match.assetKey];
    const mega = match.isMegaForm
      ? entry.mega?.find((candidate) => candidate.name === match.megaName)
      : undefined;
    if (match.isMegaForm && mega === undefined) {
      return {
        status: "unknown_reference",
        input: safeInput(trimmed),
        reason: "mega_form_index_mismatch",
      };
    }
    return {
      status: "ok",
      input: trimmed,
      assetKey: match.assetKey,
      canonicalName: match.canonicalName,
      dexId: match.dexId,
      dexName: match.dexName,
      entry,
      isMegaForm: match.isMegaForm,
      ...(mega ? { mega, megaName: mega.name } : {}),
    };
  }
  const dexSpecies = dex.species.get(trimmed);
  if (dexSpecies.exists) {
    return {
      status: "not_in_reference_snapshot",
      input: safeInput(trimmed),
      canonicalName: dexSpecies.name,
      dexId: dexSpecies.id,
      reason: "species_known_to_dex_but_absent_from_reference_snapshot",
    };
  }
  return {
    status: "unknown_reference",
    input: safeInput(trimmed),
    reason: "not_found_in_local_dex",
  };
}

function classifyLocalResource<T>(
  kind: PokeApiResourceKind,
  input: string,
  index: Map<string, LocalAssetMatch>,
  assetMap: Record<string, T>,
  dexLookup: (value: string) => { exists: boolean; name: string; id: string },
):
  | { status: "ok"; assetKey: string; canonicalName: string; entry: T }
  | {
      status: "not_in_reference_snapshot" | "unknown_reference";
      canonicalName?: string;
      reason: string;
    } {
  const match = index.get(normalizeName(input));
  if (match !== undefined) {
    return {
      status: "ok",
      assetKey: match.assetKey,
      canonicalName: match.canonicalName,
      entry: assetMap[match.assetKey],
    };
  }
  const local = dexLookup(input);
  if (local.exists) {
    const byCanonicalName = assetMap[local.name];
    if (byCanonicalName !== undefined) {
      return {
        status: "ok",
        assetKey: local.name,
        canonicalName: local.name,
        entry: byCanonicalName,
      };
    }
    return {
      status: "not_in_reference_snapshot",
      canonicalName: local.name,
      reason: `${kind}_known_to_dex_but_absent_from_reference_snapshot`,
    };
  }
  return { status: "unknown_reference", reason: "not_found_in_local_dex" };
}

function mapPokeApiFailure<T>(
  kind: PokeApiResourceKind,
  input: string,
  result: Exclude<PokeApiLookupResult, { status: "ok" }>,
): ResourceResolution<T> {
  if (result.status === "not_found") {
    return {
      status: "unknown_reference",
      kind,
      input: safeInput(input),
      reason: "pokeapi_resource_not_found",
    };
  }
  if (result.status === "invalid") {
    return { status: "unknown_reference", kind, input: safeInput(input), reason: result.reason };
  }
  return { status: "resolution_unavailable", kind, input: safeInput(input), reason: result.reason };
}

async function resolvePokeApiBackedResource<T>(
  kind: PokeApiResourceKind,
  input: string,
  options: {
    index: Map<string, LocalAssetMatch>;
    assetMap: Record<string, T>;
    dexLookup: (value: string) => { exists: boolean; name: string; id: string };
  },
  resolver: PokeApiResourceResolver,
  canonicalEditorId: boolean,
): Promise<ResourceResolution<T>> {
  const trimmed = input.trim();
  if (trimmed === "")
    return { status: "unknown_reference", kind, input, reason: "empty_reference" };

  const looksLikeUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || trimmed.startsWith("//");
  if (looksLikeUrl) {
    const parsed = parsePokeApiResourceUrl(trimmed);
    if (parsed === null) {
      return {
        status: "unknown_reference",
        kind,
        input: safeInput(trimmed),
        reason: "unsupported_url_reference",
      };
    }
    if (parsed.kind !== kind) {
      return {
        status: "unknown_reference",
        kind,
        input: safeInput(trimmed),
        reason: `url_resource_kind_mismatch_expected_${kind}`,
      };
    }
    if (/^\d+$/.test(parsed.segment)) {
      const lookup = await resolver({ kind, locator: { type: "url", url: parsed.canonicalUrl } });
      if (lookup.status !== "ok") return mapPokeApiFailure(kind, trimmed, lookup);
      const local = classifyLocalResource(
        kind,
        lookup.name,
        options.index,
        options.assetMap,
        options.dexLookup,
      );
      if (local.status !== "ok") {
        return {
          status: local.status,
          kind,
          input: safeInput(trimmed),
          ...(local.canonicalName ? { canonicalName: local.canonicalName } : {}),
          reason: local.reason,
        };
      }
      return {
        status: "ok",
        kind,
        input: trimmed,
        canonicalName: local.canonicalName,
        assetKey: local.assetKey,
        editorId: resolveCanonicalEditorId(local.canonicalName, options.dexLookup),
        editorUrl: lookup.canonicalUrl,
        entry: local.entry,
      };
    }
    const local = classifyLocalResource(
      kind,
      parsed.segment,
      options.index,
      options.assetMap,
      options.dexLookup,
    );
    if (local.status !== "ok") {
      return {
        status: local.status,
        kind,
        input: safeInput(trimmed),
        ...(local.canonicalName ? { canonicalName: local.canonicalName } : {}),
        reason: local.reason,
      };
    }
    if (!canonicalEditorId) {
      const url = canonicalPokeApiUrl(kind, parsed.segment);
      return {
        status: "ok",
        kind,
        input: trimmed,
        canonicalName: local.canonicalName,
        assetKey: local.assetKey,
        editorId: resolveCanonicalEditorId(local.canonicalName, options.dexLookup),
        editorUrl: url,
        entry: local.entry,
      };
    }
    const lookup = await resolver({ kind, locator: { type: "slug", slug: parsed.segment } });
    if (lookup.status !== "ok") return mapPokeApiFailure(kind, trimmed, lookup);
    const verified = classifyLocalResource(
      kind,
      lookup.name,
      options.index,
      options.assetMap,
      options.dexLookup,
    );
    if (verified.status !== "ok" || verified.assetKey !== local.assetKey) {
      return {
        status: "unknown_reference",
        kind,
        input: safeInput(trimmed),
        reason: "pokeapi_name_does_not_match_local_reference",
      };
    }
    return {
      status: "ok",
      kind,
      input: trimmed,
      canonicalName: local.canonicalName,
      assetKey: local.assetKey,
      editorId: resolveCanonicalEditorId(local.canonicalName, options.dexLookup),
      editorUrl: lookup.canonicalUrl,
      entry: local.entry,
    };
  }

  const local = classifyLocalResource(
    kind,
    trimmed,
    options.index,
    options.assetMap,
    options.dexLookup,
  );
  if (local.status !== "ok") {
    return {
      status: local.status,
      kind,
      input: safeInput(trimmed),
      ...(local.canonicalName ? { canonicalName: local.canonicalName } : {}),
      reason: local.reason,
    };
  }
  if (!canonicalEditorId) {
    const url = canonicalPokeApiUrl(kind, derivePokeApiSlug(local.canonicalName));
    return {
      status: "ok",
      kind,
      input: trimmed,
      canonicalName: local.canonicalName,
      assetKey: local.assetKey,
      editorId: resolveCanonicalEditorId(local.canonicalName, options.dexLookup),
      editorUrl: url,
      entry: local.entry,
    };
  }
  const slug = derivePokeApiSlug(local.canonicalName);
  const lookup = await resolver({ kind, locator: { type: "slug", slug } });
  if (lookup.status !== "ok") return mapPokeApiFailure(kind, trimmed, lookup);
  const verified = classifyLocalResource(
    kind,
    lookup.name,
    options.index,
    options.assetMap,
    options.dexLookup,
  );
  if (verified.status !== "ok" || verified.assetKey !== local.assetKey) {
    return {
      status: "unknown_reference",
      kind,
      input: safeInput(trimmed),
      reason: "pokeapi_name_does_not_match_local_reference",
    };
  }
  return {
    status: "ok",
    kind,
    input: trimmed,
    canonicalName: local.canonicalName,
    assetKey: local.assetKey,
    editorId: resolveCanonicalEditorId(local.canonicalName, options.dexLookup),
    editorUrl: lookup.canonicalUrl,
    entry: local.entry,
  };
}

export function resolveNature(input: string): NatureResolution {
  const trimmed = input.trim();
  if (trimmed === "") return { status: "unknown_reference", input: "", reason: "empty_reference" };
  const nature = dex.natures.get(trimmed);
  if (!nature.exists) {
    return {
      status: "unknown_reference",
      input: safeInput(trimmed),
      reason: "nature_not_found_in_local_dex",
    };
  }
  return { status: "ok", input: trimmed, id: nature.id, name: nature.name };
}

export function createReferenceResolver(
  pokeApiResolver: PokeApiResourceResolver = createDefaultPokeApiResolver(),
) {
  const moveOptions = {
    index: moveIndex,
    assetMap: movesByKey,
    dexLookup: (v: string) => dex.moves.get(v),
  };
  const abilityOptions = {
    index: abilityIndex,
    assetMap: abilitiesByKey,
    dexLookup: (v: string) => dex.abilities.get(v),
  };
  const itemOptions = {
    index: itemIndex,
    assetMap: itemsByKey,
    dexLookup: (v: string) => dex.items.get(v),
  };
  return {
    pokeApiResolver,
    resolveSpecies,
    resolveNature,
    resolveMove(input: string, options: { canonicalEditorId?: boolean } = {}) {
      return resolvePokeApiBackedResource<MoveEntry>(
        "move",
        input,
        moveOptions,
        pokeApiResolver,
        options.canonicalEditorId ?? false,
      );
    },
    resolveAbility(input: string, options: { canonicalEditorId?: boolean } = {}) {
      return resolvePokeApiBackedResource<AbilityEntry>(
        "ability",
        input,
        abilityOptions,
        pokeApiResolver,
        options.canonicalEditorId ?? false,
      );
    },
    resolveItem(input: string, options: { canonicalEditorId?: boolean } = {}) {
      return resolvePokeApiBackedResource<ItemEntry>(
        "item",
        input,
        itemOptions,
        pokeApiResolver,
        options.canonicalEditorId ?? false,
      );
    },
  };
}
export type ReferenceResolver = ReturnType<typeof createReferenceResolver>;

let sharedResolver: ReferenceResolver | null = null;
export function getSharedReferenceResolver(): ReferenceResolver {
  sharedResolver ??= createReferenceResolver();
  return sharedResolver;
}
