import { Redis } from "ioredis";
import { ENV } from "varlock/env";

// Reconnect at most three times, waiting 200 ms, 400 ms, then 800 ms.
const MAX_RECONNECT_ATTEMPTS = 3;
const INITIAL_RECONNECT_DELAY_MS = 200;
const MAX_RECONNECT_DELAY_MS = 1000;

type StatusLoggingClient = {
  on: (event: "connecting" | "ready" | "reconnecting" | "end", listener: () => void) => unknown;
};

export function attachStatusLogging(client: StatusLoggingClient): void {
  client.on("connecting", () => console.info("[redis] connecting"));
  client.on("ready", () => console.info("[redis] ready"));
  client.on("reconnecting", () => console.warn("[redis] reconnecting"));
  client.on("end", () => console.warn("[redis] end"));
}

export function createRedisClient(url: string | undefined): Redis {
  if (!url || url.trim() === "") {
    throw new Error("REDIS_URL is missing or empty; cannot create the Redis client.");
  }

  const client = new Redis(url, {
    retryStrategy(times) {
      if (times > MAX_RECONNECT_ATTEMPTS) {
        return null;
      }
      const delay = INITIAL_RECONNECT_DELAY_MS * 2 ** (times - 1);
      return Math.min(delay, MAX_RECONNECT_DELAY_MS);
    },
  });

  client.on("error", (error: unknown) => {
    console.error("[redis] connection error:", error);
  });

  attachStatusLogging(client);

  return client;
}

const RedisClient = createRedisClient(ENV.REDIS_URL);

export default RedisClient;
