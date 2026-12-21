import {
  getSharedReferenceResolver,
  type ReferenceResolver,
  type ResourceResolution,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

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

function clipInput(input: string): string {
  return input.length > 200 ? `${input.slice(0, 200)}…` : input;
}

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

  type AnyResolution = ResourceResolution<unknown>;
  type ScheduledTask = {
    run: () => Promise<AnyResolution>;
    timeoutFallback: () => AnyResolution;
    errorFallback: () => AnyResolution;
    resolve: (result: AnyResolution) => void;
    settled: boolean;
  };

  const cache = new Map<string, Promise<AnyResolution>>();
  const queue: ScheduledTask[] = [];
  const active = new Set<ScheduledTask>();
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function expire() {
    if (expired && active.size === 0 && queue.length === 0) {
      return;
    }
    expired = true;
    clearTimer();
    const pending = [...queue];
    queue.length = 0;
    for (const task of pending) {
      if (task.settled) {
        continue;
      }
      task.settled = true;
      task.resolve(task.timeoutFallback());
    }
    const running = [...active];
    active.clear();
    for (const task of running) {
      if (task.settled) {
        continue;
      }
      task.settled = true;
      task.resolve(task.timeoutFallback());
    }
  }

  function armTimer() {
    if (timer !== null || expired) {
      return;
    }
    const remaining = deadline - now();
    if (remaining <= 0) {
      expire();
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      expire();
    }, remaining);
  }

  function disarmTimerWhenIdle() {
    if (active.size === 0 && queue.length === 0) {
      clearTimer();
    }
  }

  function finishTask(task: ScheduledTask, result: AnyResolution) {
    if (task.settled) {
      return;
    }
    if (expired || now() >= deadline) {
      if (!expired) {
        expire();
      }
      return;
    }
    task.settled = true;
    active.delete(task);
    task.resolve(result);
    pump();
    disarmTimerWhenIdle();
  }

  async function runTaskDeferred(task: ScheduledTask): Promise<AnyResolution> {
    await Promise.resolve();
    return task.run();
  }

  function startTask(task: ScheduledTask) {
    active.add(task);
    armTimer();
    void (async () => {
      await Promise.resolve();
      if (task.settled) {
        return;
      }
      if (expired || now() >= deadline) {
        if (!expired) {
          expire();
        }
        if (!task.settled) {
          task.settled = true;
          active.delete(task);
          task.resolve(task.timeoutFallback());
        }
        return;
      }
      let result: AnyResolution;
      try {
        result = await runTaskDeferred(task);
      } catch {
        result = task.errorFallback();
      }
      finishTask(task, result);
    })();
  }

  function pump() {
    if (expired) {
      return;
    }
    while (active.size < maxConcurrent && queue.length > 0) {
      if (now() >= deadline) {
        expire();
        return;
      }
      const task = queue.shift();
      if (task === undefined || task.settled) {
        continue;
      }
      startTask(task);
    }
  }

  function schedule<T>(
    kind: "move" | "ability" | "item",
    rawInput: string,
    optionsKey: boolean,
    run: () => Promise<ResourceResolution<T>>,
  ): Promise<ResourceResolution<T>> {
    const cacheKey = `${kind}:${optionsKey ? "canonical" : "local"}:${rawInput.trim()}`;
    const cached = cache.get(cacheKey);
    if (cached !== undefined) {
      return cached as Promise<ResourceResolution<T>>;
    }
    const timeoutFallback = (): ResourceResolution<T> => ({
      status: "resolution_unavailable",
      kind,
      input: clipInput(rawInput),
      reason: "resolution_deadline_exceeded",
    });
    const errorFallback = (): ResourceResolution<T> => ({
      status: "resolution_unavailable",
      kind,
      input: clipInput(rawInput),
      reason: "resolution_error",
    });
    let resolveTask: (result: AnyResolution) => void = () => {};
    // The promise executor hands `resolve` to the scheduler queue so queued
    // tasks settle from outside; an async wrapper cannot express this bridge.
    // oxlint-disable-next-line promise/avoid-new
    const promise = new Promise<AnyResolution>((resolve) => {
      resolveTask = resolve;
    });
    cache.set(cacheKey, promise);
    if (expired || now() >= deadline) {
      if (!expired) {
        expire();
      }
      resolveTask(timeoutFallback());
      return promise as Promise<ResourceResolution<T>>;
    }
    queue.push({
      run: () => run(),
      timeoutFallback,
      errorFallback,
      resolve: resolveTask,
      settled: false,
    });
    pump();
    return promise as Promise<ResourceResolution<T>>;
  }

  const wrapped: ReferenceResolver = {
    pokeApiResolver: base.pokeApiResolver,
    resolveSpecies: base.resolveSpecies,
    resolveNature: base.resolveNature,
    resolveMove(input, resolveOptions = {}) {
      const canonical = resolveOptions.canonicalEditorId ?? false;
      return schedule("move", input, canonical, () => base.resolveMove(input, resolveOptions));
    },
    resolveAbility(input, resolveOptions = {}) {
      const canonical = resolveOptions.canonicalEditorId ?? false;
      return schedule("ability", input, canonical, () =>
        base.resolveAbility(input, resolveOptions),
      );
    },
    resolveItem(input, resolveOptions = {}) {
      const canonical = resolveOptions.canonicalEditorId ?? false;
      return schedule("item", input, canonical, () => base.resolveItem(input, resolveOptions));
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
