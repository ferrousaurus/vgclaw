import type { AccountAccess } from "#vgclaw/lib/account-access.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { authorizedStatusApiHandler, getStatusApiHandler } from "./status.ts";

const ok = () => Promise.resolve("PONG");

const access = (isAdmin: boolean): AccountAccess => ({
  id: "user-1",
  isAdmin,
  approved: true,
  discordUsername: null,
  chatCaps: { ratePerMinute: 10, dailySpendCapCents: 500, maxConcurrentStreams: 2 },
});

test("anonymous caller gets 401 and runs no probes", async () => {
  let probeCalled = false;
  const spy = () => {
    probeCalled = true;
    return Promise.resolve("PONG");
  };
  const response = await authorizedStatusApiHandler(null, { db: spy, redis: spy });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthenticated" });
  assert.equal(probeCalled, false);
});

test("authenticated non-admin gets 403 and runs no probes", async () => {
  let probeCalled = false;
  const spy = () => {
    probeCalled = true;
    return Promise.resolve("PONG");
  };
  const response = await authorizedStatusApiHandler(access(false), { db: spy, redis: spy });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "forbidden" });
  assert.equal(probeCalled, false);
});

test("admin gets the readiness payload unchanged", async () => {
  const response = await authorizedStatusApiHandler(access(true), { db: ok, redis: ok });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "healthy",
    app: "healthy",
    db: "healthy",
    redis: "healthy",
  });
});

test("readiness is healthy when both probes succeed", async () => {
  const response = await getStatusApiHandler({ db: ok, redis: ok });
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
  const response = await getStatusApiHandler({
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
  const response = await getStatusApiHandler({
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
  const response = await getStatusApiHandler({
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
  const response = await getStatusApiHandler({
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
  const response = await getStatusApiHandler({
    // eslint-disable-next-line promise/avoid-new -- never-settling probe simulates a hung database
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
