import {
  abilitiesByKey,
  itemsByKey,
  movesByKey,
  pokemonByKey,
  referenceDex,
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
  type PokeApiResourceDetails,
  type PokeApiResourceKind,
  type PokeApiResourceResolver,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";

export const dex = referenceDex;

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
      referenceSource?: "package" | "pokeapi_backup";
      packageAvailability?: "in_reference_dataset" | "not_in_reference_dataset";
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
    .replaceAll(/[^a-z0-9]/g, "");
}

function derivePokeApiSlug(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/['.]/g, "")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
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
  if (direct.exists) {
    return direct;
  }
  if (value.includes("-")) {
    const [base, suffix] = value.split("-");
    if (base !== undefined && suffix !== undefined && suffix.length > 0) {
      const shortened = dex.species.get(`${base}-${suffix.slice(0, 1)}`);
      if (shortened.exists) {
        return shortened;
      }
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
  if (trimmed === "") {
    return { status: "unknown_reference", input: "", reason: "empty_reference" };
  }

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || trimmed.startsWith("//")) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return { status: "unknown_reference", input: safeInput(trimmed), reason: "malformed_url" };
    }
    const pathMatch = /^\/api\/v2\/(?:pokemon-species|pokemon)\/(?<species>[a-z0-9-]+)\/?$/.exec(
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
      pathMatch.groups === undefined ||
      /^\d+$/.test(pathMatch.groups.species)
    ) {
      return {
        status: "unknown_reference",
        input: safeInput(trimmed),
        reason: "unsupported_species_url",
      };
    }
    return resolveSpecies(pathMatch.groups.species);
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

function normalizePokeApiMoveType(type: string): string {
  const known = dex.types.get(type);
  return known.exists && known.name !== "Stellar" ? known.name : type;
}

function normalizePokeApiItemCategory(category: string | null): string {
  if (category === null || category.trim() === "") {
    return "Unknown";
  }
  const slug = category.trim().toLowerCase();
  if (slug === "mega-stones") {
    return "Mega Stone";
  }
  if (slug === "berries") {
    return "Berry";
  }
  if (
    slug === "held-items" ||
    slug === "choice" ||
    slug === "type-enhancement" ||
    slug === "plates" ||
    slug === "species-specific" ||
    slug === "jewels" ||
    slug === "bad-held-items"
  ) {
    return "Hold Item";
  }
  return category;
}

function buildPokeApiBackupEntry<T>(
  kind: PokeApiResourceKind,
  details: PokeApiResourceDetails | undefined,
): T | null {
  if (kind === "move") {
    if (!details || details.kind !== "move" || !details.type || !details.category) {
      return null;
    }
    const entry: MoveEntry = {
      type: normalizePokeApiMoveType(details.type),
      category: details.category,
      power: details.power,
      accuracy: details.accuracy,
      pp: details.pp,
      priority: details.priority,
      ...(details.target ? { target: details.target } : {}),
      effect: details.effect,
    };
    return entry as T;
  }
  if (kind === "ability") {
    if (!details || details.kind !== "ability") {
      return null;
    }
    return { effect: details.effect } as T;
  }
  if (!details || details.kind !== "item") {
    return null;
  }
  const entry: ItemEntry = {
    category: normalizePokeApiItemCategory(details.category),
    effect: details.effect,
  };
  return entry as T;
}

function pokeApiDisplayName(lookup: Extract<PokeApiLookupResult, { status: "ok" }>): string {
  if (lookup.displayName) {
    return lookup.displayName;
  }
  return lookup.name
    .split("-")
    .filter((part) => part !== "")
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" ");
}

function resolvePokeApiFallback<T>(
  kind: PokeApiResourceKind,
  input: string,
  lookup: Extract<PokeApiLookupResult, { status: "ok" }>,
  options: {
    assetMap: Record<string, T>;
    dexLookup: (value: string) => { exists: boolean; name: string; id: string };
  },
  localFailure: {
    status: "not_in_reference_snapshot" | "unknown_reference";
    canonicalName?: string;
    reason: string;
  } | null,
  explicitResource: boolean,
): ResourceResolution<T> {
  if (localFailure?.status === "not_in_reference_snapshot") {
    return {
      status: localFailure.status,
      kind,
      input: safeInput(input),
      ...(localFailure.canonicalName ? { canonicalName: localFailure.canonicalName } : {}),
      reason: localFailure.reason,
    };
  }
  if (lookup.details === undefined) {
    if (!explicitResource && localFailure !== null) {
      return {
        status: localFailure.status,
        kind,
        input: safeInput(input),
        ...(localFailure.canonicalName ? { canonicalName: localFailure.canonicalName } : {}),
        reason: localFailure.reason,
      };
    }
    return {
      status: "resolution_unavailable",
      kind,
      input: safeInput(input),
      reason: "pokeapi_backup_details_unavailable",
    };
  }
  const entry = buildPokeApiBackupEntry<T>(kind, lookup.details);
  if (entry === null) {
    return {
      status: "resolution_unavailable",
      kind,
      input: safeInput(input),
      reason: "pokeapi_backup_details_unavailable",
    };
  }
  const canonicalName = pokeApiDisplayName(lookup);
  return {
    status: "ok",
    kind,
    input: safeInput(input),
    canonicalName,
    assetKey: canonicalName,
    editorId: resolveCanonicalEditorId(canonicalName, options.dexLookup),
    editorUrl: lookup.canonicalUrl,
    entry,
    referenceSource: "pokeapi_backup",
    packageAvailability: "not_in_reference_dataset",
  };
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
  if (trimmed === "") {
    return { status: "unknown_reference", kind, input, reason: "empty_reference" };
  }

  const localOk = (
    local: { assetKey: string; canonicalName: string; entry: T },
    editorUrl: string,
  ): ResourceResolution<T> => ({
    status: "ok",
    kind,
    input: trimmed,
    canonicalName: local.canonicalName,
    assetKey: local.assetKey,
    editorId: resolveCanonicalEditorId(local.canonicalName, options.dexLookup),
    editorUrl,
    entry: local.entry,
    referenceSource: "package",
    packageAvailability: "in_reference_dataset",
  });

  const localFailureResult = (local: {
    status: "not_in_reference_snapshot" | "unknown_reference";
    canonicalName?: string;
    reason: string;
  }): ResourceResolution<T> => ({
    status: local.status,
    kind,
    input: safeInput(trimmed),
    ...(local.canonicalName ? { canonicalName: local.canonicalName } : {}),
    reason: local.reason,
  });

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
      if (lookup.status !== "ok") {
        return mapPokeApiFailure(kind, trimmed, lookup);
      }
      const local = classifyLocalResource(
        kind,
        lookup.name,
        options.index,
        options.assetMap,
        options.dexLookup,
      );
      if (local.status === "ok") {
        return localOk(local, lookup.canonicalUrl);
      }
      if (local.status === "not_in_reference_snapshot") {
        return localFailureResult(local);
      }
      return resolvePokeApiFallback(kind, trimmed, lookup, options, local, true);
    }
    const local = classifyLocalResource(
      kind,
      parsed.segment,
      options.index,
      options.assetMap,
      options.dexLookup,
    );
    if (local.status === "ok") {
      if (!canonicalEditorId) {
        return localOk(local, canonicalPokeApiUrl(kind, parsed.segment));
      }
      const lookup = await resolver({ kind, locator: { type: "slug", slug: parsed.segment } });
      if (lookup.status !== "ok") {
        return mapPokeApiFailure(kind, trimmed, lookup);
      }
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
      return localOk(local, lookup.canonicalUrl);
    }
    if (local.status === "not_in_reference_snapshot") {
      return localFailureResult(local);
    }
    const lookup = await resolver({ kind, locator: { type: "url", url: parsed.canonicalUrl } });
    if (lookup.status !== "ok") {
      return mapPokeApiFailure(kind, trimmed, lookup);
    }
    const verifiedLocal = classifyLocalResource(
      kind,
      lookup.name,
      options.index,
      options.assetMap,
      options.dexLookup,
    );
    if (verifiedLocal.status === "ok") {
      return localOk(verifiedLocal, lookup.canonicalUrl);
    }
    if (verifiedLocal.status === "not_in_reference_snapshot") {
      return localFailureResult(verifiedLocal);
    }
    return resolvePokeApiFallback(kind, trimmed, lookup, options, verifiedLocal, true);
  }

  const local = classifyLocalResource(
    kind,
    trimmed,
    options.index,
    options.assetMap,
    options.dexLookup,
  );
  if (local.status === "ok") {
    if (!canonicalEditorId) {
      return localOk(local, canonicalPokeApiUrl(kind, derivePokeApiSlug(local.canonicalName)));
    }
    const slug = derivePokeApiSlug(local.canonicalName);
    const lookup = await resolver({ kind, locator: { type: "slug", slug } });
    if (lookup.status !== "ok") {
      return mapPokeApiFailure(kind, trimmed, lookup);
    }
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
    return localOk(local, lookup.canonicalUrl);
  }

  if (local.status === "not_in_reference_snapshot") {
    return localFailureResult(local);
  }
  const slug = derivePokeApiSlug(trimmed);
  if (slug === "") {
    return localFailureResult(local);
  }
  const lookup = await resolver({ kind, locator: { type: "slug", slug } });
  if (lookup.status !== "ok") {
    return mapPokeApiFailure(kind, trimmed, lookup);
  }
  const verifiedLocal = classifyLocalResource(
    kind,
    lookup.name,
    options.index,
    options.assetMap,
    options.dexLookup,
  );
  if (verifiedLocal.status === "ok") {
    return localOk(verifiedLocal, lookup.canonicalUrl);
  }
  if (verifiedLocal.status === "not_in_reference_snapshot") {
    return localFailureResult(verifiedLocal);
  }
  return resolvePokeApiFallback(kind, trimmed, lookup, options, verifiedLocal, false);
}

export function resolveNature(input: string): NatureResolution {
  const trimmed = input.trim();
  if (trimmed === "") {
    return { status: "unknown_reference", input: "", reason: "empty_reference" };
  }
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
