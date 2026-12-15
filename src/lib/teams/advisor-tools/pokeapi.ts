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
export type PokeApiLookupResult =
  | { status: "ok"; kind: PokeApiResourceKind; name: string; id: number; canonicalUrl: string }
  | { status: "not_found" }
  | { status: "invalid"; reason: string }
  | { status: "unavailable"; reason: string };
export type PokeApiResourceResolver = (
  request: PokeApiLookupRequest,
) => Promise<PokeApiLookupResult>;

const resourcePathPattern = /^\/api\/v2\/(move|ability|item)\/([a-z0-9-]+|\d+)\/?$/;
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
  if (url.search !== "" || url.hash !== "") return null;
  const match = resourcePathPattern.exec(url.pathname);
  if (match === null) return null;
  const kind = match[1] as PokeApiResourceKind;
  const segment = match[2];
  return { kind, segment, canonicalUrl: `${pokeApiOrigin}/${kind}/${segment}/` };
}
export function canonicalPokeApiUrl(kind: PokeApiResourceKind, idOrSlug: string | number): string {
  return `${pokeApiOrigin}/${kind}/${idOrSlug}/`;
}

export function createDefaultPokeApiResolver(
  options: { fetchImpl?: typeof fetch; timeoutMs?: number; maxCacheEntries?: number } = {},
): PokeApiResourceResolver {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = Math.max(250, Math.min(options.timeoutMs ?? 4000, 10_000));
  const maxCacheEntries = Math.max(1, options.maxCacheEntries ?? 500);
  const cache = new Map<string, PokeApiLookupResult>();

  function remember(key: string, result: PokeApiLookupResult): PokeApiLookupResult {
    if (result.status === "ok" || result.status === "not_found") {
      if (cache.size >= maxCacheEntries) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key, result);
    }
    return result;
  }

  return async function resolvePokeApiResource(
    request: PokeApiLookupRequest,
  ): Promise<PokeApiLookupResult> {
    let url: string;
    if (request.locator.type === "url") {
      const parsed = parsePokeApiResourceUrl(request.locator.url);
      if (parsed === null) return { status: "invalid", reason: "unsupported_pokeapi_url" };
      if (parsed.kind !== request.kind)
        return { status: "invalid", reason: "resource_kind_mismatch" };
      url = parsed.canonicalUrl;
    } else {
      if (!slugPattern.test(request.locator.slug)) {
        return { status: "invalid", reason: "invalid_resource_slug" };
      }
      url = `${pokeApiOrigin}/${request.kind}/${request.locator.slug}/`;
    }

    const cacheKey = `${request.kind}:${url}`;
    const cached = cache.get(cacheKey);
    if (cached !== undefined) return cached;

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
    if (response.redirected) return { status: "unavailable", reason: "redirect_blocked" };
    if (response.status === 404) return remember(cacheKey, { status: "not_found" });
    if (!response.ok) return { status: "unavailable", reason: `http_status_${response.status}` };

    const textResult = await readBoundedResponseText(response, maxPokeApiResponseBytes);
    if (textResult.status === "too_large") {
      return { status: "unavailable", reason: "response_too_large" };
    }
    if (textResult.status === "read_failed") {
      return { status: "unavailable", reason: "response_read_failed" };
    }
    let body: unknown;
    try {
      body = JSON.parse(textResult.text);
    } catch {
      return { status: "unavailable", reason: "invalid_json" };
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return { status: "unavailable", reason: "unexpected_response_shape" };
    }
    const record = body as { id?: unknown; name?: unknown };
    if (
      typeof record.id !== "number" ||
      !Number.isInteger(record.id) ||
      record.id <= 0 ||
      typeof record.name !== "string" ||
      !slugPattern.test(record.name)
    ) {
      return { status: "unavailable", reason: "unexpected_response_shape" };
    }
    return remember(cacheKey, {
      status: "ok",
      kind: request.kind,
      name: record.name,
      id: record.id,
      canonicalUrl: canonicalPokeApiUrl(request.kind, record.id),
    });
  };
}
