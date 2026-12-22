import {
  referenceDex as dex,
  type ItemEntry,
  type MoveEntry,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  canonicalPokeApiUrl,
  parsePokeApiResourceUrl,
  type PokeApiLookupResult,
  type PokeApiResourceDetails,
  type PokeApiResourceKind,
  type PokeApiResourceResolver,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import type { ResourceResolution } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

export type LocalAssetMatch = { assetKey: string; canonicalName: string };

export type ResourceLookupOptions<T> = {
  index: Map<string, LocalAssetMatch>;
  assetMap: Record<string, T>;
  dexLookup: (value: string) => { exists: boolean; name: string; id: string };
};

export function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/g, "");
}

export function safeInput(input: string): string {
  return input.length > 200 ? `${input.slice(0, 200)}…` : input;
}

const pokeApiSlugExceptions = new Map<string, string>([
  ["nidoran♀", "nidoran-f"],
  ["nidoran♂", "nidoran-m"],
]);

export function derivePokeApiSlug(name: string): string {
  const exception = pokeApiSlugExceptions.get(name.toLowerCase());
  if (exception !== undefined) {
    return exception;
  }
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

function classifyLocalResource<T>(
  kind: PokeApiResourceKind,
  input: string,
  options: ResourceLookupOptions<T>,
):
  | { status: "ok"; assetKey: string; canonicalName: string; entry: T }
  | {
      status: "not_in_reference_snapshot" | "unknown_reference";
      canonicalName?: string;
      reason: string;
    } {
  const match = options.index.get(normalizeName(input));
  if (match !== undefined) {
    return {
      status: "ok",
      assetKey: match.assetKey,
      canonicalName: match.canonicalName,
      entry: options.assetMap[match.assetKey],
    };
  }
  const local = options.dexLookup(input);
  if (local.exists) {
    const byCanonicalName = options.assetMap[local.name];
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

type PokeApiFallbackInput<T> = {
  kind: PokeApiResourceKind;
  input: string;
  lookup: Extract<PokeApiLookupResult, { status: "ok" }>;
  options: {
    assetMap: Record<string, T>;
    dexLookup: (value: string) => { exists: boolean; name: string; id: string };
  };
  localFailure: {
    status: "not_in_reference_snapshot" | "unknown_reference";
    canonicalName?: string;
    reason: string;
  } | null;
  explicitResource: boolean;
};

function resolvePokeApiFallback<T>(fallback: PokeApiFallbackInput<T>): ResourceResolution<T> {
  const { kind, input, lookup, options, localFailure, explicitResource } = fallback;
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

function localOkResolution<T>(
  kind: PokeApiResourceKind,
  trimmed: string,
  options: ResourceLookupOptions<T>,
  local: { assetKey: string; canonicalName: string; entry: T },
  editorUrl: string,
): ResourceResolution<T> {
  return {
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
  };
}

function localFailureResolution<T>(
  kind: PokeApiResourceKind,
  trimmed: string,
  local: {
    status: "not_in_reference_snapshot" | "unknown_reference";
    canonicalName?: string;
    reason: string;
  },
): ResourceResolution<T> {
  return {
    status: local.status,
    kind,
    input: safeInput(trimmed),
    ...(local.canonicalName ? { canonicalName: local.canonicalName } : {}),
    reason: local.reason,
  };
}

async function resolvePokeApiUrlResource<T>(
  kind: PokeApiResourceKind,
  trimmed: string,
  options: ResourceLookupOptions<T>,
  resolver: PokeApiResourceResolver,
  canonicalEditorId: boolean,
): Promise<ResourceResolution<T>> {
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
    const local = classifyLocalResource(kind, lookup.name, options);
    if (local.status === "ok") {
      return localOkResolution(kind, trimmed, options, local, lookup.canonicalUrl);
    }
    if (local.status === "not_in_reference_snapshot") {
      return localFailureResolution(kind, trimmed, local);
    }
    return resolvePokeApiFallback({
      kind,
      input: trimmed,
      lookup,
      options,
      localFailure: local,
      explicitResource: true,
    });
  }
  const local = classifyLocalResource(kind, parsed.segment, options);
  if (local.status === "ok") {
    if (!canonicalEditorId) {
      return localOkResolution(
        kind,
        trimmed,
        options,
        local,
        canonicalPokeApiUrl(kind, parsed.segment),
      );
    }
    const lookup = await resolver({ kind, locator: { type: "slug", slug: parsed.segment } });
    if (lookup.status !== "ok") {
      return mapPokeApiFailure(kind, trimmed, lookup);
    }
    const verified = classifyLocalResource(kind, lookup.name, options);
    if (verified.status !== "ok" || verified.assetKey !== local.assetKey) {
      return {
        status: "unknown_reference",
        kind,
        input: safeInput(trimmed),
        reason: "pokeapi_name_does_not_match_local_reference",
      };
    }
    return localOkResolution(kind, trimmed, options, local, lookup.canonicalUrl);
  }
  if (local.status === "not_in_reference_snapshot") {
    return localFailureResolution(kind, trimmed, local);
  }
  const lookup = await resolver({ kind, locator: { type: "url", url: parsed.canonicalUrl } });
  if (lookup.status !== "ok") {
    return mapPokeApiFailure(kind, trimmed, lookup);
  }
  const verifiedLocal = classifyLocalResource(kind, lookup.name, options);
  if (verifiedLocal.status === "ok") {
    return localOkResolution(kind, trimmed, options, verifiedLocal, lookup.canonicalUrl);
  }
  if (verifiedLocal.status === "not_in_reference_snapshot") {
    return localFailureResolution(kind, trimmed, verifiedLocal);
  }
  return resolvePokeApiFallback({
    kind,
    input: trimmed,
    lookup,
    options,
    localFailure: verifiedLocal,
    explicitResource: true,
  });
}

async function resolvePokeApiLocalResource<T>(
  kind: PokeApiResourceKind,
  trimmed: string,
  options: ResourceLookupOptions<T>,
  resolver: PokeApiResourceResolver,
  canonicalEditorId: boolean,
): Promise<ResourceResolution<T>> {
  const local = classifyLocalResource(kind, trimmed, options);
  if (local.status === "ok") {
    if (!canonicalEditorId) {
      return localOkResolution(
        kind,
        trimmed,
        options,
        local,
        canonicalPokeApiUrl(kind, derivePokeApiSlug(local.canonicalName)),
      );
    }
    const slug = derivePokeApiSlug(local.canonicalName);
    const lookup = await resolver({ kind, locator: { type: "slug", slug } });
    if (lookup.status !== "ok") {
      return mapPokeApiFailure(kind, trimmed, lookup);
    }
    const verified = classifyLocalResource(kind, lookup.name, options);
    if (verified.status !== "ok" || verified.assetKey !== local.assetKey) {
      return {
        status: "unknown_reference",
        kind,
        input: safeInput(trimmed),
        reason: "pokeapi_name_does_not_match_local_reference",
      };
    }
    return localOkResolution(kind, trimmed, options, local, lookup.canonicalUrl);
  }

  if (local.status === "not_in_reference_snapshot") {
    return localFailureResolution(kind, trimmed, local);
  }
  const slug = derivePokeApiSlug(trimmed);
  if (slug === "") {
    return localFailureResolution(kind, trimmed, local);
  }
  const lookup = await resolver({ kind, locator: { type: "slug", slug } });
  if (lookup.status !== "ok") {
    return mapPokeApiFailure(kind, trimmed, lookup);
  }
  const verifiedLocal = classifyLocalResource(kind, lookup.name, options);
  if (verifiedLocal.status === "ok") {
    return localOkResolution(kind, trimmed, options, verifiedLocal, lookup.canonicalUrl);
  }
  if (verifiedLocal.status === "not_in_reference_snapshot") {
    return localFailureResolution(kind, trimmed, verifiedLocal);
  }
  return resolvePokeApiFallback({
    kind,
    input: trimmed,
    lookup,
    options,
    localFailure: verifiedLocal,
    explicitResource: false,
  });
}

export function resolvePokeApiBackedResource<T>(
  kind: PokeApiResourceKind,
  input: string,
  options: ResourceLookupOptions<T>,
  resolver: PokeApiResourceResolver,
  canonicalEditorId: boolean,
): Promise<ResourceResolution<T>> {
  const trimmed = input.trim();
  if (trimmed === "") {
    // Promise.resolve matches the pre-split async wrapper: every branch of
    // this dispatcher returns a real Promise.
    return Promise.resolve({ status: "unknown_reference", kind, input, reason: "empty_reference" });
  }
  const looksLikeUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || trimmed.startsWith("//");
  if (looksLikeUrl) {
    return resolvePokeApiUrlResource(kind, trimmed, options, resolver, canonicalEditorId);
  }
  return resolvePokeApiLocalResource(kind, trimmed, options, resolver, canonicalEditorId);
}
