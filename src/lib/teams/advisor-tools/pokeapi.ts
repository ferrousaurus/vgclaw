import type { fetchCachedHttpResponse, HttpCacheRedis } from "#vgclaw/lib/http-cache.ts";
import {
  maxPokeApiResponseBytes,
  readBoundedResponseText,
} from "#vgclaw/lib/teams/advisor-tools/http-bounds.ts";

export const pokeApiOrigin = "https://pokeapi.co/api/v2";
export type PokeApiResourceKind = "move" | "ability" | "item";
export type PokeApiLookupRequest = {
  kind: PokeApiResourceKind;
  locator: { type: "url"; url: string } | { type: "slug"; slug: string };
};
export type PokeApiMoveDetails = {
  kind: "move";
  type: string | null;
  category: "Physical" | "Special" | "Status" | null;
  power: number | null;
  accuracy: number | null;
  pp: number | null;
  priority: number | null;
  target: string | null;
  effect: string;
};
export type PokeApiAbilityDetails = {
  kind: "ability";
  effect: string;
};
export type PokeApiItemDetails = {
  kind: "item";
  category: string | null;
  effect: string;
};
export type PokeApiResourceDetails =
  | PokeApiMoveDetails
  | PokeApiAbilityDetails
  | PokeApiItemDetails;
export type PokeApiLookupResult =
  | {
      status: "ok";
      kind: PokeApiResourceKind;
      name: string;
      id: number;
      canonicalUrl: string;
      displayName?: string;
      details?: PokeApiResourceDetails;
    }
  | { status: "not_found" }
  | { status: "invalid"; reason: string }
  | { status: "unavailable"; reason: string };
export type PokeApiResourceResolver = (
  request: PokeApiLookupRequest,
) => Promise<PokeApiLookupResult>;

const resourcePathPattern =
  /^\/api\/v2\/(?<kind>move|ability|item)\/(?<segment>[a-z0-9-]+|\d+)\/?$/;
const slugPattern = /^[a-z0-9-]+$/;

export function parsePokeApiResourceUrl(value: string): {
  kind: PokeApiResourceKind;
  segment: string;
  canonicalUrl: string;
} | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "pokeapi.co" ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return null;
  }
  if (url.search !== "" || url.hash !== "") {
    return null;
  }
  const match = resourcePathPattern.exec(url.pathname);
  if (match === null) {
    return null;
  }
  const kindName = match.groups?.kind;
  const segment = match.groups?.segment;
  if (kindName === undefined || segment === undefined) {
    return null;
  }
  const kind = kindName as PokeApiResourceKind;
  return { kind, segment, canonicalUrl: `${pokeApiOrigin}/${kind}/${segment}/` };
}
export function canonicalPokeApiUrl(kind: PokeApiResourceKind, idOrSlug: string | number): string {
  return `${pokeApiOrigin}/${kind}/${idOrSlug}/`;
}

function stringField(value: unknown, key: string): string | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.trim() !== "" ? field.trim() : null;
}

function numberField(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function englishEntries(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === "object" && entry !== null && !Array.isArray(entry),
  );
}

function effectText(entry: Record<string, unknown>): string | null {
  if (typeof entry.short_effect === "string") {
    return entry.short_effect;
  }
  if (typeof entry.effect === "string") {
    return entry.effect;
  }
  return null;
}

function englishEffect(record: Record<string, unknown>): string {
  for (const entry of englishEntries(record.effect_entries)) {
    const language = entry.language as { name?: unknown } | undefined;
    if (language?.name !== "en") {
      continue;
    }
    const effect = effectText(entry);
    if (effect && effect.trim() !== "") {
      return effect.trim();
    }
  }
  for (const entry of englishEntries(record.flavor_text_entries)) {
    const language = entry.language as { name?: unknown } | undefined;
    if (language?.name !== "en") {
      continue;
    }
    const text = typeof entry.flavor_text === "string" ? entry.flavor_text : null;
    if (text && text.trim() !== "") {
      return text.replaceAll(/\s+/g, " ").trim();
    }
  }
  return "";
}

function englishDisplayName(record: Record<string, unknown>): string | undefined {
  for (const entry of englishEntries(record.names)) {
    const language = entry.language as { name?: unknown } | undefined;
    if (language?.name !== "en") {
      continue;
    }
    if (typeof entry.name === "string" && entry.name.trim() !== "") {
      return entry.name.trim();
    }
  }
  return undefined;
}

type PokeApiFetchOutcome =
  | { status: "ok"; body: string }
  | { status: "not_found" }
  | { status: "unavailable"; reason: string };

function isValidPokeApiResourceBody(text: string): boolean {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return false;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return false;
  }
  const record = body as Record<string, unknown>;
  return (
    typeof record.id === "number" &&
    Number.isInteger(record.id) &&
    record.id > 0 &&
    typeof record.name === "string" &&
    slugPattern.test(record.name)
  );
}

function moveCategoryFromDamageClass(damageClass: string): PokeApiMoveDetails["category"] {
  if (damageClass === "physical") {
    return "Physical";
  }
  if (damageClass === "special") {
    return "Special";
  }
  if (damageClass === "status") {
    return "Status";
  }
  return null;
}

type PokeApiResolverOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  redis?: HttpCacheRedis;
  expirySeconds?: number;
  now?: () => Date;
};

function parsePokeApiDetails(
  kind: PokeApiResourceKind,
  record: Record<string, unknown>,
): PokeApiResourceDetails {
  if (kind === "move") {
    const rawDamageClass =
      record.damage_class && typeof record.damage_class === "object"
        ? (record.damage_class as { name?: unknown }).name
        : undefined;
    const damageClass =
      typeof rawDamageClass === "string" ? rawDamageClass.trim().toLowerCase() : "";
    const category = moveCategoryFromDamageClass(damageClass);
    return {
      kind,
      type: stringField(record.type, "name"),
      category,
      power: numberField(record.power),
      accuracy: numberField(record.accuracy),
      pp: numberField(record.pp),
      priority: numberField(record.priority),
      target: stringField(record.target, "name"),
      effect: englishEffect(record),
    };
  }
  if (kind === "ability") {
    return { kind, effect: englishEffect(record) };
  }
  return {
    kind,
    category: stringField(record.category, "name"),
    effect: englishEffect(record),
  };
}

async function fetchPokeApiDirect(
  options: PokeApiResolverOptions,
  timeoutMs: number,
  url: string,
): Promise<PokeApiFetchOutcome> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return {
      status: "unavailable",
      reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network_error",
    };
  }
  if (response.redirected) {
    return { status: "unavailable", reason: "redirect_blocked" };
  }
  if (response.status === 404) {
    return { status: "not_found" };
  }
  if (!response.ok) {
    return { status: "unavailable", reason: `http_status_${response.status}` };
  }

  const textResult = await readBoundedResponseText(response, maxPokeApiResponseBytes);
  if (textResult.status === "too_large") {
    return { status: "unavailable", reason: "response_too_large" };
  }
  if (textResult.status === "read_failed") {
    return { status: "unavailable", reason: "response_read_failed" };
  }
  return { status: "ok", body: textResult.text };
}

async function fetchPokeApiThroughCache(
  options: PokeApiResolverOptions,
  timeoutMs: number,
  url: string,
): Promise<PokeApiFetchOutcome> {
  let { redis } = options;
  let { expirySeconds } = options;
  let loadCachedHttpResponse: typeof fetchCachedHttpResponse;
  try {
    const cache = await import("#vgclaw/lib/http-cache.ts");
    ({ fetchCachedHttpResponse: loadCachedHttpResponse } = cache);
    redis ??= await cache.loadDefaultRedis();
    expirySeconds ??= await cache.loadHttpCacheExpirySeconds("POKEAPI_EXPIRY_TIME");
  } catch {
    return fetchPokeApiDirect(options, timeoutMs, url);
  }
  if (redis === undefined || expirySeconds === undefined) {
    return fetchPokeApiDirect(options, timeoutMs, url);
  }
  const result = await loadCachedHttpResponse(
    {
      provider: "pokeapi",
      url,
      expirySeconds,
      maxBytes: maxPokeApiResponseBytes,
      timeoutMs,
      headers: { accept: "application/json" },
      isCacheable: ({ body }) => isValidPokeApiResourceBody(body),
    },
    {
      redis,
      ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      ...(options.now === undefined ? {} : { now: options.now }),
    },
  );
  if (result.ok) {
    return { status: "ok", body: result.body };
  }
  if (result.reason === "http_error") {
    return result.statusCode === 404
      ? { status: "not_found" }
      : { status: "unavailable", reason: `http_status_${result.statusCode}` };
  }
  if (result.reason === "unexpected_content_type") {
    return { status: "unavailable", reason: "unexpected_content_type" };
  }
  return { status: "unavailable", reason: result.reason };
}

export function createDefaultPokeApiResolver(
  options: PokeApiResolverOptions = {},
): PokeApiResourceResolver {
  const timeoutMs = Math.max(250, Math.min(options.timeoutMs ?? 4000, 10_000));

  return async function resolvePokeApiResource(
    request: PokeApiLookupRequest,
  ): Promise<PokeApiLookupResult> {
    let url: string;
    if (request.locator.type === "url") {
      const parsed = parsePokeApiResourceUrl(request.locator.url);
      if (parsed === null) {
        return { status: "invalid", reason: "unsupported_pokeapi_url" };
      }
      if (parsed.kind !== request.kind) {
        return { status: "invalid", reason: "resource_kind_mismatch" };
      }
      url = parsed.canonicalUrl;
    } else {
      if (!slugPattern.test(request.locator.slug)) {
        return { status: "invalid", reason: "invalid_resource_slug" };
      }
      url = `${pokeApiOrigin}/${request.kind}/${request.locator.slug}/`;
    }

    // Injected fetch without Redis is a test-only bypass. Production resolves
    // through Redis, and injected Redis keeps the cache path testable.
    const outcome =
      options.redis === undefined && options.fetchImpl !== undefined
        ? await fetchPokeApiDirect(options, timeoutMs, url)
        : await fetchPokeApiThroughCache(options, timeoutMs, url);
    if (outcome.status === "not_found") {
      return { status: "not_found" };
    }
    if (outcome.status === "unavailable") {
      return { status: "unavailable", reason: outcome.reason };
    }

    let body: unknown;
    try {
      body = JSON.parse(outcome.body);
    } catch {
      return { status: "unavailable", reason: "invalid_json" };
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return { status: "unavailable", reason: "unexpected_response_shape" };
    }
    const record = body as Record<string, unknown>;
    if (
      typeof record.id !== "number" ||
      !Number.isInteger(record.id) ||
      record.id <= 0 ||
      typeof record.name !== "string" ||
      !slugPattern.test(record.name)
    ) {
      return { status: "unavailable", reason: "unexpected_response_shape" };
    }
    const displayName = englishDisplayName(record);
    return {
      status: "ok",
      kind: request.kind,
      name: record.name,
      id: record.id,
      canonicalUrl: canonicalPokeApiUrl(request.kind, record.id),
      ...(displayName ? { displayName } : {}),
      details: parsePokeApiDetails(request.kind, record),
    };
  };
}
