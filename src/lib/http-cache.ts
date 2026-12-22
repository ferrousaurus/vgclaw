import { readBoundedResponseText } from "#vgclaw/lib/teams/advisor-tools/http-bounds.ts";

export const httpCacheKeyPrefix = "vgclaw:http-cache";
export const redisOperationTimeoutMs = 250;

export function isRedisQueueable(status: string): boolean {
  return status === "connecting" || status === "reconnecting";
}

const utf8Encoder = new TextEncoder();

export type HttpCacheRedis = {
  status: string;
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, expiryMode: "EX", expirySeconds: number) => Promise<unknown>;
};

export type HttpCacheDeps = {
  redis: HttpCacheRedis;
  fetchImpl?: typeof fetch;
  now?: () => Date;
};

export type HttpCacheOptions = {
  provider: string;
  url: string;
  expirySeconds: number;
  maxBytes: number;
  timeoutMs: number;
  headers?: Record<string, string>;
  contentTypeIncludes?: string;
  isCacheable?: (response: {
    statusCode: number;
    body: string;
    contentType: string | null;
  }) => boolean;
};

export type HttpCacheResult =
  | {
      ok: true;
      statusCode: number;
      body: string;
      contentType: string | null;
      fetchedAt: string;
      cacheHit: boolean;
    }
  | {
      ok: false;
      reason:
        | "timeout"
        | "network_error"
        | "redirect_blocked"
        | "unexpected_content_type"
        | "response_too_large"
        | "response_read_failed";
    }
  | { ok: false; reason: "http_error"; statusCode: number };

type StoredCacheEntry = {
  version: 1;
  statusCode: number;
  body: string;
  contentType: string | null;
  fetchedAt: string;
};

const inFlight = new Map<string, Promise<HttpCacheResult>>();

export function httpCacheKey(provider: string, url: string): string {
  return `${httpCacheKeyPrefix}:${provider}:${url}`;
}

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

async function ignoreLateRejection(operationPromise: Promise<unknown>): Promise<void> {
  try {
    await operationPromise;
  } catch {
    // A queued command can fail after the timeout wins; the caller already fell back.
  }
}

async function withRedisTimeout<T>(operation: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const operationPromise = operation();
    // A queued command can reject after the timeout wins the race; keep that late
    // rejection from becoming an unhandled rejection.
    void ignoreLateRejection(operationPromise);
    return await Promise.race([
      operationPromise,
      // eslint-disable-next-line promise/avoid-new -- setTimeout rejects this timeout promise from a callback.
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("redis_operation_timeout")),
          redisOperationTimeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function matchesContentType(contentType: string | null, includes: string | undefined): boolean {
  if (includes === undefined) {
    return true;
  }
  const lowered = (contentType ?? "").toLowerCase();
  return lowered === "" || lowered.includes(includes.toLowerCase());
}

function isCacheableEntry(
  options: HttpCacheOptions,
  entry: { statusCode: number; body: string; contentType: string | null },
): boolean {
  if (options.isCacheable === undefined) {
    return true;
  }
  try {
    return options.isCacheable(entry);
  } catch {
    return false;
  }
}

function parseStoredEntry(raw: string, maxBytes: number): StoredCacheEntry | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (record.version !== 1) {
    return null;
  }
  if (
    typeof record.statusCode !== "number" ||
    !Number.isInteger(record.statusCode) ||
    record.statusCode < 200 ||
    record.statusCode >= 300
  ) {
    return null;
  }
  if (typeof record.body !== "string") {
    return null;
  }
  if (utf8Encoder.encode(record.body).byteLength > maxBytes) {
    return null;
  }
  if (record.contentType !== null && typeof record.contentType !== "string") {
    return null;
  }
  if (typeof record.fetchedAt !== "string" || Number.isNaN(Date.parse(record.fetchedAt))) {
    return null;
  }
  return {
    version: 1,
    statusCode: record.statusCode,
    body: record.body,
    contentType: record.contentType,
    fetchedAt: record.fetchedAt,
  };
}

export async function fetchCachedHttpResponse(
  options: HttpCacheOptions,
  deps: HttpCacheDeps,
): Promise<HttpCacheResult> {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const now = deps.now ?? (() => new Date());
  const key = httpCacheKey(options.provider, options.url);
  const { redis } = deps;

  if (redis.status === "ready" || isRedisQueueable(redis.status)) {
    try {
      const raw = await withRedisTimeout(() => redis.get(key));
      if (raw !== null) {
        const entry = parseStoredEntry(raw, options.maxBytes);
        if (
          entry !== null &&
          matchesContentType(entry.contentType, options.contentTypeIncludes) &&
          isCacheableEntry(options, entry)
        ) {
          return {
            ok: true,
            statusCode: entry.statusCode,
            body: entry.body,
            contentType: entry.contentType,
            fetchedAt: entry.fetchedAt,
            cacheHit: true,
          };
        }
      }
    } catch {
      // Redis failures or slow commands fall back to a normal bounded fetch.
    }
  }

  const existing = inFlight.get(key);
  if (existing !== undefined) {
    return await existing;
  }

  const missPromise = (async (): Promise<HttpCacheResult> => {
    let response: Response;
    try {
      response = await fetchImpl(options.url, {
        method: "GET",
        headers: options.headers ?? {},
        redirect: "error",
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      return {
        ok: false,
        reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network_error",
      };
    }
    if (response.redirected) {
      return { ok: false, reason: "redirect_blocked" };
    }
    if (!response.ok) {
      return { ok: false, reason: "http_error", statusCode: response.status };
    }

    const contentType = response.headers.get("content-type");
    if (!matchesContentType(contentType, options.contentTypeIncludes)) {
      return { ok: false, reason: "unexpected_content_type" };
    }

    const textResult = await readBoundedResponseText(response, options.maxBytes);
    if (textResult.status === "too_large") {
      return { ok: false, reason: "response_too_large" };
    }
    if (textResult.status === "read_failed") {
      return { ok: false, reason: "response_read_failed" };
    }

    const result = {
      ok: true as const,
      statusCode: response.status,
      body: textResult.text,
      contentType,
      fetchedAt: now().toISOString(),
      cacheHit: false,
    };

    const cacheable = isPositiveInteger(options.expirySeconds) && isCacheableEntry(options, result);

    if (cacheable && (redis.status === "ready" || isRedisQueueable(redis.status))) {
      const entry: StoredCacheEntry = {
        version: 1,
        statusCode: result.statusCode,
        body: result.body,
        contentType: result.contentType,
        fetchedAt: result.fetchedAt,
      };
      try {
        await withRedisTimeout(() =>
          redis.set(key, JSON.stringify(entry), "EX", options.expirySeconds),
        );
      } catch {
        // Cache write failures or slow commands must not fail the fetched response.
      }
    }

    return result;
  })();

  inFlight.set(key, missPromise);
  try {
    return await missPromise;
  } finally {
    inFlight.delete(key);
  }
}

export function loadDefaultRedis(): Promise<HttpCacheRedis> {
  return import("#vgclaw/lib/redis/client.ts").then(({ default: redis }) => redis);
}

export function loadHttpCacheExpirySeconds(
  variable: "POKEAPI_EXPIRY_TIME" | "PIKALYTICS_EXPIRY_TIME",
): Promise<number> {
  return import("varlock/env").then(({ ENV }) => ENV[variable]);
}
