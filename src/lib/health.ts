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

const jsonResponse = (body: HealthResponseBody | ReadinessResponseBody, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });

export const healthyResponse = () => jsonResponse({ status: "healthy", app: "healthy" }, 200);

const runProbe = async (probe: DependencyProbe, timeoutMs: number): Promise<HealthStatus> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<HealthStatus>((resolve) => {
    timer = setTimeout(() => resolve("unhealthy"), timeoutMs);
  });
  const result = Promise.resolve()
    .then(probe)
    .then(
      () => "healthy" as const,
      () => "unhealthy" as const,
    );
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

export const readinessResponse = async ({
  db = probeDatabase,
  redis = probeRedis,
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS,
}: ReadinessOptions = {}) => {
  const [dbStatus, redisStatus] = await Promise.all([
    runProbe(db, timeoutMs),
    runProbe(redis, timeoutMs),
  ]);
  const healthy = dbStatus === "healthy" && redisStatus === "healthy";
  return jsonResponse(
    {
      status: healthy ? "healthy" : "unhealthy",
      app: "healthy",
      db: dbStatus,
      redis: redisStatus,
    },
    healthy ? 200 : 503,
  );
};
