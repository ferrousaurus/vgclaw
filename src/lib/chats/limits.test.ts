import assert from "node:assert/strict";
import { test } from "node:test";
import {
  centsToDollars,
  DEFAULT_CHAT_CAPS,
  dollarsToCents,
  resolveChatCaps,
} from "#vgclaw/lib/chats/caps.ts";

// limits.ts imports the shared Redis client, which reads REDIS_URL through
// varlock's ENV at import time. Under tsx there is no Vite plugin, so seed a
// minimal pre-resolved varlock env blob the way client.test.ts does.
const dummyRedisUrl = "redis://127.0.0.1:6399";
process.env.REDIS_URL = dummyRedisUrl;
process.env.__VARLOCK_ENV = JSON.stringify({
  config: { REDIS_URL: { value: dummyRedisUrl } },
  settings: {},
});

const {
  acquireChatStream,
  chatRateKey,
  chatSpendKey,
  chatStreamCountKey,
  checkChatRateLimit,
  checkChatSpend,
  LimiterUnavailableError,
  recordChatSpend,
  releaseStreamSlotOnClose,
  reportedCostCents,
  RATE_WINDOW_SECONDS,
  secondsUntilUtcMidnight,
} = await import("#vgclaw/lib/chats/limits.ts");

type Entry = { value: number; expiresAt: number | null };
type Call = { command: string; key: string; argument?: number };

/** An in-memory stand-in for the limiter's Redis commands. */
class FakeRedis {
  readonly entries = new Map<string, Entry>();
  readonly calls: Call[] = [];
  readonly failCommands = new Set<string>();
  now = Date.now();

  private pruned(key: string): Entry | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) {
      return undefined;
    }
    if (entry.expiresAt !== null && entry.expiresAt <= this.now) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  private record(command: string, key: string, argument?: number): void {
    this.calls.push(argument === undefined ? { command, key } : { command, key, argument });
    if (this.failCommands.has(command)) {
      throw new Error(`Redis ${command} failed`);
    }
  }

  // eslint-disable-next-line eslint/require-await -- implements LimiterRedisClient; throws must reject
  async incr(key: string): Promise<number> {
    this.record("incr", key);
    const entry = this.pruned(key);
    const value = (entry?.value ?? 0) + 1;
    this.entries.set(key, { value, expiresAt: entry?.expiresAt ?? null });
    return value;
  }

  // eslint-disable-next-line eslint/require-await -- implements LimiterRedisClient; throws must reject
  async decr(key: string): Promise<number> {
    this.record("decr", key);
    const entry = this.pruned(key);
    const value = (entry?.value ?? 0) - 1;
    this.entries.set(key, { value, expiresAt: entry?.expiresAt ?? null });
    return value;
  }

  // eslint-disable-next-line eslint/require-await -- implements LimiterRedisClient; throws must reject
  async incrby(key: string, increment: number): Promise<number> {
    this.record("incrby", key, increment);
    const entry = this.pruned(key);
    const value = (entry?.value ?? 0) + increment;
    this.entries.set(key, { value, expiresAt: entry?.expiresAt ?? null });
    return value;
  }

  // eslint-disable-next-line eslint/require-await -- implements LimiterRedisClient; throws must reject
  async expire(key: string, seconds: number): Promise<number> {
    this.record("expire", key, seconds);
    const entry = this.pruned(key);
    if (entry === undefined) {
      return 0;
    }
    entry.expiresAt = this.now + seconds * 1000;
    return 1;
  }

  // eslint-disable-next-line eslint/require-await -- implements LimiterRedisClient; throws must reject
  async get(key: string): Promise<string | null> {
    this.record("get", key);
    const entry = this.pruned(key);
    return entry === undefined ? null : String(entry.value);
  }

  // eslint-disable-next-line eslint/require-await -- implements LimiterRedisClient; throws must reject
  async ttl(key: string): Promise<number> {
    this.record("ttl", key);
    const entry = this.pruned(key);
    if (entry === undefined) {
      return -2;
    }
    if (entry.expiresAt === null) {
      return -1;
    }
    return Math.max(0, Math.ceil((entry.expiresAt - this.now) / 1000));
  }
}

async function expectLimiterUnavailableError(promise: Promise<unknown>): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof LimiterUnavailableError);
    assert.equal(error.name, "LimiterUnavailableError");
    return true;
  });
}

test("caps read returns defaults when no override row exists", () => {
  assert.deepEqual(resolveChatCaps(null), {
    ratePerMinute: 10,
    dailySpendCapCents: 500,
    maxConcurrentStreams: 2,
  });
  assert.deepEqual(
    resolveChatCaps({ ratePerMinute: 4, dailySpendCapCents: null, maxConcurrentStreams: 1 }),
    { ratePerMinute: 4, dailySpendCapCents: 500, maxConcurrentStreams: 1 },
  );
  assert.deepEqual(
    resolveChatCaps({ ratePerMinute: 3, dailySpendCapCents: 1200, maxConcurrentStreams: 5 }),
    { ratePerMinute: 3, dailySpendCapCents: 1200, maxConcurrentStreams: 5 },
  );
});

test("rate bucket allows the default ten requests per minute then rejects", async () => {
  const redis = new FakeRedis();
  for (let count = 0; count < DEFAULT_CHAT_CAPS.ratePerMinute; count += 1) {
    assert.deepEqual(await checkChatRateLimit("user-1", DEFAULT_CHAT_CAPS.ratePerMinute, redis), {
      allowed: true,
    });
  }

  assert.deepEqual(await checkChatRateLimit("user-1", DEFAULT_CHAT_CAPS.ratePerMinute, redis), {
    allowed: false,
    retryAfterSeconds: RATE_WINDOW_SECONDS,
  });
  assert.equal(redis.calls.filter((call) => call.command === "expire").length, 1);
});

test("rate bucket honours a per-user override", async () => {
  const redis = new FakeRedis();
  for (let count = 0; count < 3; count += 1) {
    assert.deepEqual(await checkChatRateLimit("user-override", 3, redis), { allowed: true });
  }

  assert.deepEqual(await checkChatRateLimit("user-override", 3, redis), {
    allowed: false,
    retryAfterSeconds: RATE_WINDOW_SECONDS,
  });
});

test("keys are scoped to the access.id user id, never an IP address", async () => {
  assert.equal(chatRateKey("user-1"), "vgclaw:chat:rate:user-1");
  assert.equal(chatStreamCountKey("user-1"), "vgclaw:chat:streams:user-1");
  const now = new Date("2026-12-21T12:00:00.000Z");
  assert.equal(chatSpendKey("user-1", now), "vgclaw:chat:spend:user-1:2026-12-21");

  const redis = new FakeRedis();
  await checkChatRateLimit("user-1", 10, redis);
  await checkChatRateLimit("user-2", 10, redis);
  assert.deepEqual(
    redis.calls.map((call) => call.key),
    [
      "vgclaw:chat:rate:user-1",
      "vgclaw:chat:rate:user-1",
      "vgclaw:chat:rate:user-2",
      "vgclaw:chat:rate:user-2",
    ],
  );
});

test("concurrency counter rejects over the cap without leaking a slot and DECR releases", async () => {
  const redis = new FakeRedis();
  const first = await acquireChatStream("user-1", 2, redis);
  const second = await acquireChatStream("user-1", 2, redis);
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);

  assert.deepEqual(await acquireChatStream("user-1", 2, redis), { allowed: false });
  assert.equal(redis.entries.get(chatStreamCountKey("user-1"))?.value, 2);

  assert.ok(first.allowed);
  assert.ok(second.allowed);
  await first.lease.release();
  assert.equal(redis.entries.get(chatStreamCountKey("user-1"))?.value, 1);
  await second.lease.release();
  assert.equal(redis.entries.get(chatStreamCountKey("user-1"))?.value, 0);
  await second.lease.release();
  assert.equal(redis.entries.get(chatStreamCountKey("user-1"))?.value, 0);
});

test("stream lease DECR runs on completion, error, and early stop", async () => {
  const redis = new FakeRedis();
  const activeCount = () => redis.entries.get(chatStreamCountKey("user-1"))?.value ?? 0;

  const completed = await acquireChatStream("user-1", 2, redis);
  assert.ok(completed.allowed);
  const delivered: number[] = [];
  for await (const chunk of releaseStreamSlotOnClose(
    (async function* twoChunks() {
      yield 1;
      yield 2;
    })(),
    completed.lease.release,
  )) {
    delivered.push(chunk);
  }
  assert.deepEqual(delivered, [1, 2]);
  assert.equal(activeCount(), 0);

  const failed = await acquireChatStream("user-1", 2, redis);
  assert.ok(failed.allowed);
  await assert.rejects(async () => {
    for await (const _chunk of releaseStreamSlotOnClose(
      (async function* failingStream() {
        yield 1;
        throw new Error("stream failed");
      })(),
      failed.lease.release,
    )) {
      /* Drain until the source throws. */
    }
  }, /stream failed/);
  assert.equal(activeCount(), 0);

  const stopped = await acquireChatStream("user-1", 2, redis);
  assert.ok(stopped.allowed);
  for await (const _chunk of releaseStreamSlotOnClose(
    (async function* twoChunks() {
      yield 1;
      yield 2;
    })(),
    stopped.lease.release,
  )) {
    break;
  }
  assert.equal(activeCount(), 0);
});

test("spend accumulates cost and rejects at the cap until UTC midnight", async () => {
  const redis = new FakeRedis();
  const now = new Date("2026-12-21T23:00:00.000Z");
  const key = chatSpendKey("user-1", now);

  assert.deepEqual(await checkChatSpend("user-1", 500, redis, now), { allowed: true });
  await recordChatSpend("user-1", 250, redis, now);
  assert.deepEqual(await checkChatSpend("user-1", 200, redis, now), {
    allowed: false,
    retryAfterSeconds: 3600,
  });
  await recordChatSpend("user-1", 250, redis, now);
  assert.deepEqual(await checkChatSpend("user-1", 500, redis, now), {
    allowed: false,
    retryAfterSeconds: 3600,
  });
  assert.equal(redis.entries.get(key)?.value, 500);
  assert.equal(
    redis.calls.find((call) => call.command === "expire")?.argument,
    secondsUntilUtcMidnight(now),
  );
  assert.equal(secondsUntilUtcMidnight(new Date("2026-12-21T00:00:00.000Z")), 86_400);
});

test("unreported usage counts as $0 and adds no spend", async () => {
  // eslint-disable-next-line unicorn/no-useless-undefined -- parameter is required and undefined exercises the unreported-usage path
  assert.equal(reportedCostCents(undefined), 0);
  assert.equal(reportedCostCents(null), 0);
  assert.equal(reportedCostCents({}), 0);
  assert.equal(reportedCostCents({ cost: 0 }), 0);
  assert.equal(reportedCostCents({ cost: Number.NaN }), 0);
  assert.equal(reportedCostCents({ cost: -1 }), 0);
  assert.equal(reportedCostCents({ cost: 1.5 }), 150);

  const redis = new FakeRedis();
  const now = new Date("2026-12-21T12:00:00.000Z");
  const usageWithoutCost = { promptTokens: 10, completionTokens: 5, totalTokens: 15 };
  await recordChatSpend(
    "user-1",
    reportedCostCents(usageWithoutCost as { cost?: number }),
    redis,
    now,
  );
  assert.equal(redis.calls.length, 0);
  assert.deepEqual(await checkChatSpend("user-1", 500, redis, now), { allowed: true });
});

test("dollar strings convert to integer cents without float drift", () => {
  assert.equal(dollarsToCents("5"), 500);
  assert.equal(dollarsToCents("5.00"), 500);
  assert.equal(dollarsToCents("0.29"), 29);
  assert.equal(dollarsToCents("12.3"), 1230);
  assert.equal(dollarsToCents(""), null);
  assert.equal(dollarsToCents("5.123"), null);
  assert.equal(dollarsToCents("-1"), null);
  assert.equal(centsToDollars(500), "5.00");
  assert.equal(centsToDollars(29), "0.29");
  assert.equal(centsToDollars(0), "0.00");
});

test("Redis command failures throw LimiterUnavailableError for every limiter operation", async () => {
  const rateIncr = new FakeRedis();
  rateIncr.failCommands.add("incr");
  await expectLimiterUnavailableError(checkChatRateLimit("user-1", 10, rateIncr));

  const rateExpire = new FakeRedis();
  rateExpire.failCommands.add("expire");
  await expectLimiterUnavailableError(checkChatRateLimit("user-1", 10, rateExpire));

  const streamIncr = new FakeRedis();
  streamIncr.failCommands.add("incr");
  await expectLimiterUnavailableError(acquireChatStream("user-1", 2, streamIncr));

  const streamDecr = new FakeRedis();
  streamDecr.failCommands.add("decr");
  await expectLimiterUnavailableError(acquireChatStream("user-1", 0, streamDecr));

  const spendGet = new FakeRedis();
  spendGet.failCommands.add("get");
  await expectLimiterUnavailableError(checkChatSpend("user-1", 500, spendGet));

  const spendIncrBy = new FakeRedis();
  spendIncrBy.failCommands.add("incrby");
  await expectLimiterUnavailableError(recordChatSpend("user-1", 25, spendIncrBy));

  const spendExpire = new FakeRedis();
  spendExpire.failCommands.add("expire");
  await expectLimiterUnavailableError(recordChatSpend("user-1", 25, spendExpire));
});
