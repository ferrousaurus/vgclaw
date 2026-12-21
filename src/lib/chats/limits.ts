import RedisClient from "#vgclaw/lib/redis/client.ts";

const KEY_PREFIX = "vgclaw:chat";

/** Window for the per-minute request limit. */
export const RATE_WINDOW_SECONDS = 60;

/**
 * The Redis commands the limiter uses. The default is the shared ioredis
 * client; tests pass a stub with the same shape.
 */
export type LimiterRedisClient = {
  incr: (key: string) => Promise<number>;
  expire: (key: string, seconds: number) => Promise<number>;
  decr: (key: string) => Promise<number>;
  incrby: (key: string, increment: number) => Promise<number>;
  get: (key: string) => Promise<string | null>;
  ttl: (key: string) => Promise<number>;
};

/** Thrown when a Redis command fails; the route maps it to HTTP 503. */
export class LimiterUnavailableError extends Error {
  constructor(cause: unknown) {
    super("The chat limiter is unavailable because Redis failed.", { cause });
    this.name = "LimiterUnavailableError";
  }
}

async function runCommand<T>(command: () => Promise<T>): Promise<T> {
  try {
    return await command();
  } catch (error) {
    throw error instanceof LimiterUnavailableError ? error : new LimiterUnavailableError(error);
  }
}

/** Keys are always scoped to the session user id, never to an IP address. */
export const chatRateKey = (userId: string) => `${KEY_PREFIX}:rate:${userId}`;

export const chatStreamCountKey = (userId: string) => `${KEY_PREFIX}:streams:${userId}`;

const utcDateKey = (now: Date) => now.toISOString().slice(0, 10);

export const chatSpendKey = (userId: string, now: Date) =>
  `${KEY_PREFIX}:spend:${userId}:${utcDateKey(now)}`;

/** Seconds from `now` until the next 00:00:00 UTC. */
export function secondsUntilUtcMidnight(now: Date = new Date()): number {
  const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 1000));
}

export type RateLimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Per-user rate check: INCR the user's counter and start the 60-second expiry
 * on the first request of the window.
 */
export async function checkChatRateLimit(
  userId: string,
  ratePerMinute: number,
  client: LimiterRedisClient = RedisClient,
): Promise<RateLimitDecision> {
  const key = chatRateKey(userId);
  const count = await runCommand(() => client.incr(key));

  if (count === 1) {
    await runCommand(() => client.expire(key, RATE_WINDOW_SECONDS));
  }

  if (count <= ratePerMinute) {
    return { allowed: true };
  }

  const ttl = await runCommand(() => client.ttl(key));
  return {
    allowed: false,
    retryAfterSeconds: ttl > 0 ? ttl : RATE_WINDOW_SECONDS,
  };
}

export type ChatStreamLease = {
  /** DECR the active-stream counter once; further calls are no-ops. */
  release: () => Promise<void>;
};

export type StreamLimitDecision = { allowed: true; lease: ChatStreamLease } | { allowed: false };

/**
 * Per-user concurrency check: INCR on acquire, DECR when the caller releases
 * the returned lease. An over-cap request puts the count back immediately.
 */
export async function acquireChatStream(
  userId: string,
  maxConcurrentStreams: number,
  client: LimiterRedisClient = RedisClient,
): Promise<StreamLimitDecision> {
  const key = chatStreamCountKey(userId);
  const active = await runCommand(() => client.incr(key));

  if (active > maxConcurrentStreams) {
    await runCommand(() => client.decr(key));
    return { allowed: false };
  }

  let released = false;
  return {
    allowed: true,
    lease: {
      release: async () => {
        if (released) {
          return;
        }
        released = true;
        await runCommand(() => client.decr(key));
      },
    },
  };
}

/** Release the stream lease in a `finally`, including error and early-stop paths. */
export async function* releaseStreamSlotOnClose<T>(
  stream: AsyncIterable<T>,
  release: () => Promise<void>,
): AsyncGenerator<T> {
  try {
    yield* stream;
  } finally {
    await release();
  }
}

export type SpendLimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** Read the user's daily spend counter against their cap. */
export async function checkChatSpend(
  userId: string,
  dailySpendCapCents: number,
  client: LimiterRedisClient = RedisClient,
  now: Date = new Date(),
): Promise<SpendLimitDecision> {
  const key = chatSpendKey(userId, now);
  const stored = await runCommand(() => client.get(key));
  const spentCents = stored === null ? 0 : Number(stored);

  if (Number.isFinite(spentCents) && spentCents < dailySpendCapCents) {
    return { allowed: true };
  }

  return { allowed: false, retryAfterSeconds: secondsUntilUtcMidnight(now) };
}

/**
 * Convert a provider-reported cost in USD to integer cents. Missing, zero,
 * negative, or non-finite costs count as $0.
 */
export function reportedCostCents(usage: { cost?: number } | null | undefined): number {
  const cost = usage?.cost;
  if (typeof cost !== "number" || !Number.isFinite(cost) || cost <= 0) {
    return 0;
  }
  return Math.round(cost * 100);
}

/**
 * Add a request's cost in cents to the user's daily counter and expire the key
 * at the next UTC midnight. Zero cents makes no Redis write.
 */
export async function recordChatSpend(
  userId: string,
  costCents: number,
  client: LimiterRedisClient = RedisClient,
  now: Date = new Date(),
): Promise<void> {
  const cents = Number.isFinite(costCents) && costCents > 0 ? Math.round(costCents) : 0;
  if (cents === 0) {
    return;
  }

  const key = chatSpendKey(userId, now);
  await runCommand(() => client.incrby(key, cents));
  await runCommand(() => client.expire(key, secondsUntilUtcMidnight(now)));
}
