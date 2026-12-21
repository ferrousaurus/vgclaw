import type { ResourceResolution } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";

type AnyResolution = ResourceResolution<unknown>;

type ScheduledTask = {
  run: () => Promise<AnyResolution>;
  timeoutFallback: () => AnyResolution;
  errorFallback: () => AnyResolution;
  resolve: (result: AnyResolution) => void;
  settled: boolean;
};

type SchedulerState = {
  deadline: number;
  now: () => number;
  maxConcurrent: number;
  cache: Map<string, Promise<AnyResolution>>;
  queue: ScheduledTask[];
  active: Set<ScheduledTask>;
  expired: boolean;
  timer: ReturnType<typeof setTimeout> | null;
};

export type ResolutionSchedulerOptions = {
  deadline: number;
  now: () => number;
  maxConcurrent: number;
};

function clipInput(input: string): string {
  return input.length > 200 ? `${input.slice(0, 200)}…` : input;
}

function clearTimer(state: SchedulerState) {
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
}

function expire(state: SchedulerState) {
  if (state.expired && state.active.size === 0 && state.queue.length === 0) {
    return;
  }
  state.expired = true;
  clearTimer(state);
  const pending = [...state.queue];
  state.queue.length = 0;
  for (const task of pending) {
    if (task.settled) {
      continue;
    }
    task.settled = true;
    task.resolve(task.timeoutFallback());
  }
  const running = [...state.active];
  state.active.clear();
  for (const task of running) {
    if (task.settled) {
      continue;
    }
    task.settled = true;
    task.resolve(task.timeoutFallback());
  }
}

function armTimer(state: SchedulerState) {
  if (state.timer !== null || state.expired) {
    return;
  }
  const remaining = state.deadline - state.now();
  if (remaining <= 0) {
    expire(state);
    return;
  }
  state.timer = setTimeout(() => {
    state.timer = null;
    expire(state);
  }, remaining);
}

function disarmTimerWhenIdle(state: SchedulerState) {
  if (state.active.size === 0 && state.queue.length === 0) {
    clearTimer(state);
  }
}

function finishTask(state: SchedulerState, task: ScheduledTask, result: AnyResolution) {
  if (task.settled) {
    return;
  }
  if (state.expired || state.now() >= state.deadline) {
    if (!state.expired) {
      expire(state);
    }
    return;
  }
  task.settled = true;
  state.active.delete(task);
  task.resolve(result);
  pump(state);
  disarmTimerWhenIdle(state);
}

async function runTaskDeferred(task: ScheduledTask): Promise<AnyResolution> {
  await Promise.resolve();
  return task.run();
}

function startTask(state: SchedulerState, task: ScheduledTask) {
  state.active.add(task);
  armTimer(state);
  void (async () => {
    await Promise.resolve();
    if (task.settled) {
      return;
    }
    if (state.expired || state.now() >= state.deadline) {
      if (!state.expired) {
        expire(state);
      }
      if (!task.settled) {
        task.settled = true;
        state.active.delete(task);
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
    finishTask(state, task, result);
  })();
}

function pump(state: SchedulerState) {
  if (state.expired) {
    return;
  }
  while (state.active.size < state.maxConcurrent && state.queue.length > 0) {
    if (state.now() >= state.deadline) {
      expire(state);
      return;
    }
    const task = state.queue.shift();
    if (task === undefined || task.settled) {
      continue;
    }
    startTask(state, task);
  }
}

function scheduleTask<T>(
  state: SchedulerState,
  kind: "move" | "ability" | "item",
  rawInput: string,
  optionsKey: boolean,
  run: () => Promise<ResourceResolution<T>>,
): Promise<ResourceResolution<T>> {
  const cacheKey = `${kind}:${optionsKey ? "canonical" : "local"}:${rawInput.trim()}`;
  const cached = state.cache.get(cacheKey);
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
  state.cache.set(cacheKey, promise);
  if (state.expired || state.now() >= state.deadline) {
    if (!state.expired) {
      expire(state);
    }
    resolveTask(timeoutFallback());
    return promise as Promise<ResourceResolution<T>>;
  }
  state.queue.push({
    run: () => run(),
    timeoutFallback,
    errorFallback,
    resolve: resolveTask,
    settled: false,
  });
  pump(state);
  return promise as Promise<ResourceResolution<T>>;
}

export function createResolutionScheduler(options: ResolutionSchedulerOptions) {
  const state: SchedulerState = {
    deadline: options.deadline,
    now: options.now,
    maxConcurrent: options.maxConcurrent,
    cache: new Map(),
    queue: [],
    active: new Set(),
    expired: false,
    timer: null,
  };
  return {
    schedule<T>(
      kind: "move" | "ability" | "item",
      rawInput: string,
      optionsKey: boolean,
      run: () => Promise<ResourceResolution<T>>,
    ): Promise<ResourceResolution<T>> {
      return scheduleTask(state, kind, rawInput, optionsKey, run);
    },
  };
}
