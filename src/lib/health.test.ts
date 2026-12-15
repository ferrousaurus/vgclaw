import assert from "node:assert/strict";
import { test } from "node:test";
import { healthyResponse, readinessResponse } from "#vgclaw/lib/health.ts";

const ok = () => Promise.resolve("PONG");

test("health response is healthy and not cached", async () => {
  const response = healthyResponse();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { status: "healthy", app: "healthy" });
});

test("readiness is healthy when both probes succeed", async () => {
  const response = await readinessResponse({ db: ok, redis: ok });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    status: "healthy",
    app: "healthy",
    db: "healthy",
    redis: "healthy",
  });
});

test("readiness reports only db unhealthy when db probe fails", async () => {
  const response = await readinessResponse({
    db: () => Promise.reject(new Error("postgres://user:secret@host/db")),
    redis: ok,
  });
  const text = await response.text();
  assert.equal(response.status, 503);
  assert.deepEqual(JSON.parse(text), {
    status: "unhealthy",
    app: "healthy",
    db: "unhealthy",
    redis: "healthy",
  });
  assert.ok(!text.includes("secret"));
});

test("readiness reports only redis unhealthy when redis probe fails", async () => {
  const response = await readinessResponse({
    db: ok,
    redis: () => Promise.reject(new Error("NOAUTH secret")),
  });
  const text = await response.text();
  assert.equal(response.status, 503);
  assert.deepEqual(JSON.parse(text), {
    status: "unhealthy",
    app: "healthy",
    db: "healthy",
    redis: "unhealthy",
  });
  assert.ok(!text.includes("secret"));
});

test("readiness reports both dependencies unhealthy when both fail", async () => {
  const response = await readinessResponse({
    db: () => Promise.reject(new Error("db failed")),
    redis: () => Promise.reject(new Error("redis failed")),
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    status: "unhealthy",
    app: "healthy",
    db: "unhealthy",
    redis: "unhealthy",
  });
});

test("readiness treats synchronous probe errors as unhealthy", async () => {
  const response = await readinessResponse({
    db: () => {
      throw new Error("synchronous db failure");
    },
    redis: ok,
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    status: "unhealthy",
    app: "healthy",
    db: "unhealthy",
    redis: "healthy",
  });
});

test("readiness bounds probe waits with a timeout", async () => {
  const response = await readinessResponse({
    db: () => new Promise(() => {}),
    redis: ok,
    timeoutMs: 20,
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    status: "unhealthy",
    app: "healthy",
    db: "unhealthy",
    redis: "healthy",
  });
});
