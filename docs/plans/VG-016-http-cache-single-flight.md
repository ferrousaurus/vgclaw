---
ticket: VG-016
title: "Add single-flight to the HTTP cache to deduplicate concurrent misses"
---

## Goal

Concurrent cache misses for the same URL share one upstream fetch: the first miss
starts it, the rest await the same promise, so the byte and time budget pays for a
Pikalytics-sized body once, not twice. Failures never poison the shared entry, and the
Redis and caller surfaces are untouched.

## Current behavior

- **The cache path:** `fetchCachedHttpResponse`
  (`src/lib/http-cache.ts:157-255`) is the single fetch-and-cache function for both
  external callers: the PokeAPI client
  (`src/lib/pokeapi/bridge.ts:168`) and the advisor metagame tool
  (`src/lib/teams/advisor-tools/metagame.ts:260`, loaded lazily at
  `src/lib/teams/advisor-tools/pokeapi.ts:294-297`).
- **The miss sequence:** the function reads Redis first, only while
  `redis.status === "ready"` (`http-cache.ts:166-189`). On a miss it fetches upstream
  directly, with the bounded timeout and `redirect: "error"`
  (`http-cache.ts:191-205`), then writes the entry back to Redis when cacheable
  (`http-cache.ts:235-252`).
- **No in-flight coordination:** nothing deduplicates the fetch. Two simultaneous
  requests for the same uncached URL both miss Redis, both fetch, and both `set`. The
  cache key is identical in both runs (`httpCacheKey`, `http-cache.ts:64-66`), so
  correctness holds — the last write wins — but the byte and time budget pays twice.
  Pikalytics bodies run to the ~2,000,000-byte cap
  (`docs/ai-advisor-tools.md:48`), so the doubled cost lands exactly when several tool
  invocations resolve the same reference at once.
- **Test harness:** `src/lib/http-cache.test.ts:61-77` already counts upstream fetches
  through a fake `fetchImpl`, so a single-fetch assertion extends an existing pattern.

## Implementation steps

All changes run in the ticket's worktree. No database involvement; no generated files.

1. **Add the in-flight map and the dedupe in `src/lib/http-cache.ts`.**
   - Add a module-scoped `const inFlight = new Map<string, Promise<HttpCacheResult>>()`.
   - Inside `fetchCachedHttpResponse` (`http-cache.ts:157-255`), keep the Redis
     ready-gated read (`http-cache.ts:166-189`) exactly as is. After it misses, check
     `inFlight` for `key` (`httpCacheKey(options.provider, options.url)`,
     `http-cache.ts:163`, `64-66`): if an entry exists, await and return it.
   - Otherwise, wrap the existing miss sequence — the bounded fetch
     (`http-cache.ts:191-233`) plus the cacheability check and Redis write
     (`http-cache.ts:235-252`) — into one promise, insert it into `inFlight` under
     `key` before awaiting, and delete the entry in a `finally` when the promise
     settles. Return that promise to the first caller and to every concurrent joiner.
   **Why the whole miss sequence lives inside the shared promise:** concurrent callers
   then share one fetch *and* one Redis write, and every joiner receives the identical
   `HttpCacheResult`, so "last write wins" stays true with a single write.
   **Why the `finally` delete is load-bearing:** a settled entry left in the map would
   cache the failure — the exact trap the `vgclaw-advisor-changes` skill warns about
   (memoized failures, VG-020/VG-014). Deleting on settle, success or failure, makes
   the next miss after a failed fetch start a real fetch again.

2. **Touch nothing else in the cache.** The ready-gate
   (`http-cache.ts:166-189`), the cacheability checks (`http-cache.ts:235`), the write
   path (`http-cache.ts:237-252`), and the exported type shapes `HttpCacheDeps`,
   `HttpCacheOptions`, and `HttpCacheResult` (`http-cache.ts:14-54`) stay as they are.
   `bridge.ts:168`, `metagame.ts:260`, and `pokeapi.ts:294-297` need no edits. Why:
   the spec's constraints scope this ticket to deduplicating concurrent misses;
   VG-039 (Redis not-ready bypass window) and VG-040 (timeout sizing for large
   bodies) own the neighbouring areas and remain separate open tickets.

3. **Add the single-fetch and failure tests to `src/lib/http-cache.test.ts`.**
   Extend `createRefetchHarness` (`http-cache.test.ts:61-88`) so the fake `fetchImpl`
   can hold its first response on a deferred promise the test releases by hand — this
   guarantees the two calls overlap instead of racing to completion.
   - **Single fetch:** start two `fetchCachedHttpResponse` calls on one URL (same
     `baseOptions`, `http-cache.test.ts:52-59`) under `Promise.all` with both started
     before releasing the deferred response. Assert `fetchCount() === 1` and that both
     results are `ok: true` with identical bodies and `cacheHit: false`.
   - **Failure is not poison:** make the first fetch reject (driving the
     `network_error` branch, `http-cache.ts:199-205`). Assert the first result is
     `ok: false, reason: "network_error"`, then call again on the same URL and assert
     it fetches upstream a second time (`fetchCount() === 2`) and succeeds — proving
     the settled entry left the map and the failure was not cached.
   - **Cache hit still wins:** with the entry written to Redis and not expired, a
     concurrent call still returns `cacheHit: true` from the Redis path
     (`http-cache.test.ts:97` already covers the sequential version; assert only that
     the new map check sits *after* the Redis read, so a hit never joins a fetch).

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/http-cache.test.ts` — the `--tsconfig` flag is mandatory; without it JSX suites fail with "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm test` — the spec requires the full suite before claiming done; `package-data-backup.test.ts` and the metagame suites drive the same cache path and must stay green.

## Rollback and risks

- **Revert path:** `git revert` the single commit touching `src/lib/http-cache.ts` and
  `src/lib/http-cache.test.ts`. No callers, schemas, or generated files are involved,
  so the revert is complete and safe.
- **Stuck-promise risk:** if the shared fetch promise never settled, same-key callers
  would hang. The fetch already carries `AbortSignal.timeout(options.timeoutMs)`
  (`http-cache.ts:197`), and every post-fetch branch returns, so the promise always
  settles and the `finally` always clears the map entry. The single-fetch test's
  deferred release also proves the join path unwinds.
- **Scope boundary:** this is in-process deduplication only. Multiple server instances
  still pay the same fetch concurrently; a cross-instance (Redis-lock) version is a
  different design with different failure modes and stays out of this ticket.
- **Follow-up ticket worth filing:** only if production logs show multi-instance
  duplicate fetches mattering — file it as "cross-instance single-flight for the HTTP
  cache", referencing this plan's map-based design as the in-process precedent.

## Completion log — 2026-12-21

### What changed

- In `src/lib/http-cache.ts`, I added a module-level map called `inFlight`. It holds
  one pending promise for each cache key.
- The Redis read still runs first, exactly as before. Only after a Redis miss does
  the code check the map. If another caller already started a fetch for that key,
  the new caller waits on the same promise and gets the same result.
- The first miss runs the whole remaining sequence — the bounded upstream fetch,
  the response checks, the cacheability check, and the Redis write — inside one
  shared promise. The promise is stored in the map before the first caller awaits
  it.
- The map entry is removed in a `finally` block when the promise settles, whether
  the fetch succeeded or failed. A later caller after a failure starts a real fetch
  again instead of receiving the old failure.
- In `src/lib/http-cache.test.ts`, I extended `createRefetchHarness` with two
  options: one holds the first response until the test releases it, and one makes
  the first fetch reject with a network error. I also added a small `createDeferred`
  helper.
- I added three tests:
  1. Two concurrent misses share one upstream fetch and one Redis write, and both
     callers get the same body with `cacheHit: false`.
  2. A failed first fetch returns `network_error`, and the next call fetches again
     and succeeds.
  3. While a miss is held in flight, a second call still reads an entry from Redis
     and returns `cacheHit: true` without joining the fetch.
- I set the ticket status to `in-progress`, then to `completed` after all checks
  passed.

### Deviations from the plan

The steps were followed in order with no material deviations. Small implementation
details:

- The single-fetch test waits with `node:timers/promises` `setTimeout(0)` after
  starting both calls. This lets both calls pass the Redis read and reach the map
  check before the test releases the held response.
- The cache-hit ordering test seeds Redis while a fetch for the same key is still
  held. This proves the map check comes after the Redis read; a plain stored entry
  could be tested without an in-flight fetch and would not show the order.
- I ran `pnpm exec oxfmt` on the two changed source files, as the spec's lint and
  format section asks. I did not run a build, because the plan's Verification
  section does not require one and no build was attempted.

### Verification evidence

All commands ran inside the worktree
`/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-016-http-cache-single-flight`.

| Command | Exit status | Result |
| --- | --- | --- |
| `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/http-cache.test.ts` | 0 | 8 tests passed, 0 failed |
| `pnpm lint` | 0 | oxlint and react-doctor passed with no issues |
| `pnpm test` | 0 | 245 tests passed, 0 failed |

An earlier `pnpm lint` run exited 1. Most new lines from the test additions pushed
`src/lib/http-cache.test.ts` over the 500-line limit. One Promise executor parameter
also did not match the linter's required name. I fixed both in the test file, ran
`pnpm exec oxfmt` on the changed files, and the final lint passed as listed above.

### Worktree and merge notes

- Branch: `VG-016-http-cache-single-flight`, created from `main` at `ae92d80`.
- The plan and spec files were copied into the worktree from the main checkout and
  committed with the work.
- The worktree branch starts from `main`, so sibling lane VG-039's changes to the
  Redis ready-gate in `src/lib/http-cache.ts` are not present here. This lane did
  not change that gate, but both lanes touch the same function, so the merge
  reviewer should expect overlap around `fetchCachedHttpResponse`.
- No out-of-scope problems were found. No database, generated files, callers, or
  types were changed.
