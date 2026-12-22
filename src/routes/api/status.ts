import type { AccountAccess } from "#vgclaw/lib/account-access.ts";
import { jsonError } from "#vgclaw/lib/http-error.ts";
import { createFileRoute } from "@tanstack/react-router";

export type HealthStatus = "healthy" | "unhealthy";

export type HealthResponseBody = {
  status: HealthStatus;
  app: "healthy";
};

export type ReadinessResponseBody = HealthResponseBody & {
  db: HealthStatus;
  redis: HealthStatus;
};

export type DependencyProbe = () => Promise<unknown> | unknown;

export type ReadinessOptions = {
  db?: DependencyProbe;
  redis?: DependencyProbe;
  timeoutMs?: number;
};

const DEFAULT_PROBE_TIMEOUT_MS = 3000;

const runProbe = async (probe: DependencyProbe, timeoutMs: number): Promise<HealthStatus> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // eslint-disable-next-line promise/avoid-new -- setTimeout resolves this timeout promise from a callback.
  const timeout = new Promise<HealthStatus>((resolve) => {
    timer = setTimeout(() => resolve("unhealthy"), timeoutMs);
  });
  const result = (async (): Promise<HealthStatus> => {
    try {
      await Promise.resolve();
      await probe();
      return "healthy" as const;
    } catch {
      return "unhealthy" as const;
    }
  })();
  try {
    return await Promise.race([result, timeout]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
};

// Imports stay lazy so health checks start even when a service module cannot
// initialize, and the liveness endpoint never loads dependency clients.
export const probeDatabase = async () => {
  const { default: db } = await import("#vgclaw/lib/db/client.ts");
  await db.$client.query("SELECT 1");
};

export const probeRedis = async () => {
  const { default: redis } = await import("#vgclaw/lib/redis/client.ts");
  // ioredis queues commands while connecting or reconnecting; only ping a
  // ready client so the check cannot sit in an offline queue.
  if (redis.status !== "ready") {
    throw new Error("redis not ready");
  }
  await redis.ping();
};

export const getStatusApiHandler = async ({
  db = probeDatabase,
  redis = probeRedis,
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS,
}: ReadinessOptions = {}) => {
  const [dbStatus, redisStatus] = await Promise.all([
    runProbe(db, timeoutMs),
    runProbe(redis, timeoutMs),
  ]);
  const healthy = dbStatus === "healthy" && redisStatus === "healthy";
  return Response.json(
    {
      status: healthy ? "healthy" : "unhealthy",
      app: "healthy",
      db: dbStatus,
      redis: redisStatus,
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    },
  );
};

export const authorizedStatusApiHandler = (
  access: AccountAccess | null,
  options: ReadinessOptions = {},
) => {
  if (access === null) {
    return jsonError(401, "unauthenticated");
  }
  if (!access.isAdmin) {
    return jsonError(403, "forbidden");
  }
  return getStatusApiHandler(options);
};

export const Route = createFileRoute("/api/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getAccountAccess } = await import("#vgclaw/lib/account-access.ts");
        return authorizedStatusApiHandler(await getAccountAccess(request.headers), {
          db: probeDatabase,
          redis: probeRedis,
          timeoutMs: DEFAULT_PROBE_TIMEOUT_MS,
        });
      },
    },
  },
});
