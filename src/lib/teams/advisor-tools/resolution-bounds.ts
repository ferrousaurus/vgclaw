import {
  getSharedReferenceResolver,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { createResolutionScheduler } from "#vgclaw/lib/teams/advisor-tools/resolution-scheduler.ts";

export const DEFAULT_RESOLUTION_TIMEOUT_MS = 8000;
export const DEFAULT_MAX_CONCURRENT_RESOLUTIONS = 4;

export type ResolutionBudgetOptions = {
  timeoutMs?: number;
  resolutionTimeoutMs?: number;
  maxConcurrent?: number;
  maxConcurrentResolutions?: number;
  resolutionConcurrency?: number;
  now?: () => number;
};

const boundedResolvers = new WeakSet<object>();

function resolveTimeoutMs(options: ResolutionBudgetOptions): number {
  const requested =
    options.timeoutMs ?? options.resolutionTimeoutMs ?? DEFAULT_RESOLUTION_TIMEOUT_MS;
  return Math.max(1, Math.min(Math.trunc(requested), 60_000));
}

function resolveMaxConcurrent(options: ResolutionBudgetOptions): number {
  const requested =
    options.maxConcurrent ??
    options.maxConcurrentResolutions ??
    options.resolutionConcurrency ??
    DEFAULT_MAX_CONCURRENT_RESOLUTIONS;
  return Math.max(1, Math.min(Math.trunc(requested), 16));
}

export function isBoundedReferenceResolver(resolver: ReferenceResolver): boolean {
  return boundedResolvers.has(resolver);
}

/**
 * Wraps one tool invocation's resolver with a shared deadline, a small
 * concurrency cap, and per-invocation memoization. Requests queued after the
 * deadline never reach the underlying resolver; unresolved references return
 * explicit resolution_unavailable results instead of being skipped.
 */
export function createBoundedReferenceResolver(
  base: ReferenceResolver,
  options: ResolutionBudgetOptions = {},
): ReferenceResolver {
  if (isBoundedReferenceResolver(base)) {
    return base;
  }
  const timeoutMs = resolveTimeoutMs(options);
  const maxConcurrent = resolveMaxConcurrent(options);
  const now = options.now ?? (() => Date.now());
  const deadline = now() + timeoutMs;
  const scheduler = createResolutionScheduler({ deadline, now, maxConcurrent });
  const wrapped: ReferenceResolver = {
    pokeApiResolver: base.pokeApiResolver,
    resolveSpecies: base.resolveSpecies,
    resolveNature: base.resolveNature,
    resolveMove(input, resolveOptions = {}) {
      const canonical = resolveOptions.canonicalEditorId ?? false;
      return scheduler.schedule("move", input, canonical, () =>
        base.resolveMove(input, resolveOptions),
      );
    },
    resolveAbility(input, resolveOptions = {}) {
      const canonical = resolveOptions.canonicalEditorId ?? false;
      return scheduler.schedule("ability", input, canonical, () =>
        base.resolveAbility(input, resolveOptions),
      );
    },
    resolveItem(input, resolveOptions = {}) {
      const canonical = resolveOptions.canonicalEditorId ?? false;
      return scheduler.schedule("item", input, canonical, () =>
        base.resolveItem(input, resolveOptions),
      );
    },
  };
  boundedResolvers.add(wrapped);
  return wrapped;
}

export function ensureBoundedReferenceResolver(
  resolver?: ReferenceResolver,
  options: ResolutionBudgetOptions = {},
): ReferenceResolver {
  const base = resolver ?? getSharedReferenceResolver();
  if (isBoundedReferenceResolver(base)) {
    return base;
  }
  return createBoundedReferenceResolver(base, options);
}
