---
kind: spec
ticket: VG-016
verified: 2026-12-21
---

# Add single-flight to the HTTP cache to deduplicate concurrent misses

**Purpose:** review and plan the change that makes concurrent cache misses for the same
URL share one upstream fetch instead of paying for it twice.
**Reader:** the developer reviewing this spec, and the session that plans and executes
the ticket. **Verified:** 2026-12-21.

## Current behavior

- **The cache path:** `fetchCachedHttpResponse`
  ([http-cache.ts:157-255](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L157-L255))
  is the single fetch-and-cache function for both external callers: the PokeAPI client
  ([bridge.ts:168](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/pokeapi/bridge.ts#L168))
  and the advisor metagame tool
  ([metagame.ts:260](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/metagame.ts#L260),
  loaded lazily at
  [pokeapi.ts:294-297](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/pokeapi.ts#L294-L297)).
- **Citation drift:** the ticket cites `src/lib/http-cache.ts:110-130`. That range now
  holds `isCacheableEntry` and `parseStoredEntry`
  ([http-cache.ts:100-155](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L100-L155));
  the miss-then-fetch path the ticket describes lives at lines 157-255.
- **The miss sequence:** the function reads Redis first, only while
  `redis.status === "ready"`
  ([http-cache.ts:166-189](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L166-L189)).
  On a miss it fetches upstream directly, with the bounded timeout and
  `redirect: "error"`
  ([http-cache.ts:191-205](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L191-L205)),
  then writes the entry back to Redis when cacheable
  ([http-cache.ts:235-252](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L235-L252)).
- **No in-flight coordination:** nothing deduplicates the fetch. Two simultaneous
  requests for the same uncached URL both miss Redis, both fetch, and both `set`. The
  cache key is identical in both runs
  ([httpCacheKey, http-cache.ts:64-66](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L64-L66)),
  so correctness holds — the last write wins — but the byte and time budget pays twice.
  Pikalytics bodies run to the ~2,000,000-byte cap
  ([ai-advisor-tools.md:48](file:///Users/jordanrust/source/ferrousaurus/vgclaw/docs/ai-advisor-tools.md#L48)),
  so the doubled cost lands exactly when several tool invocations resolve the same
  reference at once.

## Required end state

- **First miss fetches, the rest wait:** an in-process in-flight promise map keyed by
  `httpCacheKey(provider, url)` makes the first miss start the fetch; concurrent misses
  for the same key await the same promise, so exactly one upstream fetch runs
  (mirrors the ticket's Resolution section).
- **Single-fetch test:** a unit test drives two concurrent `fetchCachedHttpResponse`
  calls on one URL with a counting fake `fetchImpl` and asserts a single upstream fetch
  (mirrors the ticket's Verification section). The existing test harness already counts
  fetches
  ([http-cache.test.ts:61-77](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.test.ts#L61-L77)),
  so the new case extends it.

## Constraints

- **In-process scope:** the map is in-process memory, not a Redis lock. Cross-instance
  deduplication is out of scope.
- **Failures must not poison:** the map entry is removed when the promise settles,
  success or failure. A failed fetch must be retried by the next miss — the
  `vgclaw-advisor-changes` skill warns against caching a failure by accident, and a
  settled-promise map is exactly that trap.
- **Redis rules unchanged:** keep the ready-gate
  ([http-cache.ts:166-189](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L166-L189)),
  the cacheability checks
  ([http-cache.ts:235](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L235)),
  and the write path
  ([http-cache.ts:237-252](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L237-L252))
  as they are. VG-039 (Redis not-ready bypass window) and VG-040 (timeout sizing for
  large bodies) own those areas; both are separate, still-open tickets read for shared
  context here.
- **Caller surface unchanged:** `HttpCacheDeps`, `HttpCacheOptions`, and
  `HttpCacheResult` keep their shapes
  ([http-cache.ts:14-54](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/http-cache.ts#L14-L54)),
  so `bridge.ts`, `metagame.ts`, and `pokeapi.ts` need no edits.
- **One ticket, one problem:** dedupe concurrent misses only. Do not add caching of
  failures, request coalescing across providers, or any new network behavior.

## Verification

- **Focused suite:**
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/http-cache.test.ts`
  with new cases for the concurrent single-fetch assertion and for failure handling —
  a first failed fetch must not stop a later call from fetching again.
- **Lint and format:** run `pnpm exec oxlint` and `pnpm exec oxfmt` on the changed
  files only.
- **Full suite:** `pnpm test` before claiming done.
- **Manual runtime check:** none required. Optionally watch logs during an advisor chat
  that resolves several references to the same move and confirm one upstream fetch.
