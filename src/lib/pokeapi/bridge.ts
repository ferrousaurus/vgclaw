import {
  fetchCachedHttpResponse,
  loadDefaultRedis,
  loadHttpCacheExpirySeconds,
  type HttpCacheRedis,
} from "#vgclaw/lib/http-cache.ts";

export const pokeApiBaseOrigin = "https://pokeapi.co";
export const maxPokeApiBridgeResponseBytes = 4_000_000;
export const pokeApiBridgeTimeoutMs = 10_000;

const maxBridgePathAndQueryLength = 1024;
const allowedQueryParameters = new Set(["limit", "offset", "q"]);
const pathSegmentPattern = /^[A-Za-z0-9_-]+$/;

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if ((value.codePointAt(index) ?? 0) <= 31) {
      return true;
    }
  }
  return false;
}

export type PokeApiBridgePath = {
  url: string;
  pathAndQuery: string;
};

function buildQueryString(rawQuery: string): string | null {
  if (rawQuery === "") {
    return "";
  }
  if (rawQuery.length > 512) {
    return null;
  }
  const params = new URLSearchParams(rawQuery);
  const seen = new Set<string>();
  for (const [key, parameterValue] of params) {
    if (!allowedQueryParameters.has(key) || seen.has(key)) {
      return null;
    }
    seen.add(key);
    if (key === "limit" || key === "offset") {
      if (!/^\d{1,9}$/.test(parameterValue)) {
        return null;
      }
    } else if (parameterValue.length > 100 || hasControlCharacter(parameterValue)) {
      return null;
    }
  }
  const serialized = params.toString();
  return serialized === "" ? "" : `?${serialized}`;
}

export function resolvePokeApiBridgePath(value: string): PokeApiBridgePath | null {
  if (value.length === 0 || value.length > maxBridgePathAndQueryLength) {
    return null;
  }
  if (!value.startsWith("/api/v2/")) {
    return null;
  }
  if (value.includes("#") || value.includes("\\")) {
    return null;
  }

  const queryIndex = value.indexOf("?");
  const rawPath = queryIndex === -1 ? value : value.slice(0, queryIndex);
  const rawQuery = queryIndex === -1 ? "" : value.slice(queryIndex + 1);
  if (rawPath.includes("%") || rawPath.includes("//")) {
    return null;
  }

  const pathWithoutTrailingSlash = rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
  if (pathWithoutTrailingSlash === "") {
    return null;
  }
  const segments = pathWithoutTrailingSlash.split("/").slice(1);
  if (segments.length < 3) {
    return null;
  }
  if (segments.some((segment) => !pathSegmentPattern.test(segment))) {
    return null;
  }

  const search = buildQueryString(rawQuery);
  if (search === null) {
    return null;
  }

  const pathAndQuery = `${rawPath}${search}`;
  let url: URL;
  try {
    url = new URL(pathAndQuery, pokeApiBaseOrigin);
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
  return { url: url.toString(), pathAndQuery };
}

export type PokeApiBridgeResult =
  | { status: "ok"; statusCode: number; body: string; contentType: string }
  | { status: "invalid" }
  | { status: "http_error"; statusCode: number }
  | {
      status: "unavailable";
      reason:
        | "timeout"
        | "network_error"
        | "redirect_blocked"
        | "unexpected_content_type"
        | "response_too_large"
        | "response_read_failed";
    };

export type PokeApiBridgeDeps = {
  redis?: HttpCacheRedis;
  fetchImpl?: typeof fetch;
  expirySeconds?: number;
  now?: () => Date;
};

function isJsonObjectOrArray(text: string): boolean {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null;
  } catch {
    return false;
  }
}

const disabledCacheRedis: HttpCacheRedis = {
  status: "unavailable",
  get: () => Promise.resolve(null),
  set: () => Promise.resolve(null),
};

export async function fetchPokeApiBridgeResource(
  pathAndQuery: string,
  deps: PokeApiBridgeDeps = {},
): Promise<PokeApiBridgeResult> {
  const resolved = resolvePokeApiBridgePath(pathAndQuery);
  if (resolved === null) {
    return { status: "invalid" };
  }

  let { redis } = deps;
  let { expirySeconds } = deps;
  if (redis === undefined || expirySeconds === undefined) {
    try {
      redis ??= await loadDefaultRedis();
      expirySeconds ??= await loadHttpCacheExpirySeconds("POKEAPI_EXPIRY_TIME");
    } catch {
      redis = disabledCacheRedis;
      expirySeconds ??= 1;
    }
  }

  const result = await fetchCachedHttpResponse(
    {
      provider: "pokeapi",
      url: resolved.url,
      expirySeconds,
      maxBytes: maxPokeApiBridgeResponseBytes,
      timeoutMs: pokeApiBridgeTimeoutMs,
      headers: { accept: "application/json" },
      isCacheable: ({ body }) => isJsonObjectOrArray(body),
    },
    {
      redis,
      ...(deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl }),
      ...(deps.now === undefined ? {} : { now: deps.now }),
    },
  );

  if (result.ok) {
    return {
      status: "ok",
      statusCode: result.statusCode,
      body: result.body,
      contentType: result.contentType ?? "application/json",
    };
  }
  if (result.reason === "http_error") {
    return { status: "http_error", statusCode: result.statusCode };
  }
  return { status: "unavailable", reason: result.reason };
}
