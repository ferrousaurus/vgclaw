import assert from "node:assert/strict";
import { test } from "node:test";
import type { MoveEntry } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import type {
  ReferenceResolver,
  ResourceResolution,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import { analyzeTeamStructure } from "#vgclaw/lib/teams/advisor-tools/analysis.ts";
import {
  getMetagameSnapshot,
  metagameUsageLimitation,
} from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import { createBoundedReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

function gatedResolver() {
  const base = createFakeResolver();
  let block = true;
  let started = 0;
  let active = 0;
  let maxActive = 0;
  const releases: (() => void)[] = [];
  function gate<T>(run: () => Promise<T>): Promise<T> {
    started += 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    if (!block) {
      return run().finally(() => {
        active -= 1;
      });
    }
    // eslint-disable-next-line promise/avoid-new -- deferred gate stores resolve/reject so tests can release queued work
    return new Promise<T>((resolve, reject) => {
      releases.push(async () => {
        active -= 1;
        try {
          resolve(await run());
        } catch (error) {
          reject(error);
        }
      });
    });
  }
  const resolver: ReferenceResolver = {
    ...base,
    resolveMove: (input, options) => gate(() => base.resolveMove(input, options)),
    resolveAbility: (input, options) => gate(() => base.resolveAbility(input, options)),
    resolveItem: (input, options) => gate(() => base.resolveItem(input, options)),
  };
  return {
    resolver,
    releaseAll() {
      for (const release of releases.splice(0)) {
        release();
      }
    },
    unblock() {
      block = false;
    },
    counts() {
      return { started, active, maxActive };
    },
  };
}

test("tool resolution respects deadline and concurrency cap, reports unknowns, never starts queued work after deadline, and uses a fresh budget next invocation", async () => {
  const gated = gatedResolver();
  const roster = makeRoster([makeSlot("Venusaur")]);
  const tools = createAdvisorServerTools(
    { roster, battleFormat: "doubles" },
    {
      resolver: gated.resolver,
      resolutionTimeoutMs: 30,
      maxConcurrentResolutions: 2,
    },
  );
  const startedAt = Date.now();
  const legalityExecute = tools[1].execute;
  assert.ok(legalityExecute);
  const result = await legalityExecute({});
  const elapsed = Date.now() - startedAt;
  assert.ok(elapsed < 1000, `deadline should settle quickly, took ${elapsed}ms`);
  const countsAtReturn = gated.counts();
  assert.equal(countsAtReturn.maxActive, 2);
  assert.equal(countsAtReturn.started, 2);
  assert.equal(result.teamStatus, "unknown");
  const issues = result.issues as { code: string; severity: string }[];
  assert.ok(issues.some((issue) => issue.severity === "unknown"));
  const slots = result.slots as {
    status: string;
    ability: { status: string } | null;
    item: { status: string } | null;
    moves: { status: string }[];
  }[];
  assert.equal(slots[0].ability?.status, "resolution_unavailable");
  assert.equal(slots[0].item?.status, "resolution_unavailable");
  assert.ok(slots[0].moves.every((move) => move.status === "resolution_unavailable"));
  gated.releaseAll();
  // eslint-disable-next-line promise/avoid-new -- intentional short delay while deferred resolutions settle
  await new Promise((resolve) => {
    setTimeout(resolve, 5);
  });
  assert.equal(gated.counts().started, 2, "queued work must not start after deadline");
  gated.unblock();
  const second = await legalityExecute({});
  assert.equal(second.teamStatus, "partial_valid");
  assert.equal(second.summary.unknowns, 0);
});

test("bounded resolver coalesces duplicate in-flight and unavailable lookups", async () => {
  const base = createFakeResolver();
  let moveCalls = 0;
  let unavailableCalls = 0;
  const counting: ReferenceResolver = {
    ...base,
    resolveMove: (input, options) => {
      moveCalls += 1;
      return base.resolveMove(input, options);
    },
    // eslint-disable-next-line eslint/require-await -- ReferenceResolver contract requires a Promise
    resolveItem: async (input) => {
      unavailableCalls += 1;
      return {
        status: "resolution_unavailable",
        kind: "item",
        input,
        reason: "simulated_unavailable",
      };
    },
  };
  const bounded = createBoundedReferenceResolver(counting, {
    timeoutMs: 500,
    maxConcurrent: 2,
  });
  const [a, b] = await Promise.all([
    bounded.resolveMove("Tailwind"),
    bounded.resolveMove("Tailwind"),
  ]);
  assert.equal(a.status, "ok");
  assert.equal(b.status, "ok");
  assert.equal(moveCalls, 1);
  const [firstItem, secondItem] = await Promise.all([
    bounded.resolveItem("Focus Sash"),
    bounded.resolveItem("Focus Sash"),
  ]);
  assert.equal(firstItem.status, "resolution_unavailable");
  assert.equal(secondItem.status, "resolution_unavailable");
  assert.equal(unavailableCalls, 1);
});

test("preview shares one resolution budget and memoizes references across repeated inspections", async () => {
  const base = createFakeResolver();
  let protectMoveCalls = 0;
  const counting: ReferenceResolver = {
    ...base,
    resolveMove: (input, options) => {
      if (input === "protect") {
        protectMoveCalls += 1;
      }
      return base.resolveMove(input, options);
    },
  };
  const venusaur = canonicalSlot(makeSlot("Venusaur"));
  venusaur.moves[0] = { id: "protect" };
  const tools = createAdvisorServerTools(
    { roster: makeRoster([venusaur]), battleFormat: "doubles" },
    { resolver: counting },
  );
  const previewExecute = tools[6].execute;
  assert.ok(previewExecute);
  const preview = await previewExecute({
    slot: 2,
    patch: { species: "Whimsicott" },
  });
  assert.equal(preview.status, "preview");
  assert.equal(
    protectMoveCalls,
    1,
    "same move reference should coalesce across preview inspections",
  );

  const gated = gatedResolver();
  let fetches = 0;
  const slowTools = createAdvisorServerTools(
    { roster: makeRoster([canonicalSlot(makeSlot("Venusaur"))]), battleFormat: "doubles" },
    { resolver: gated.resolver, resolutionTimeoutMs: 30, maxConcurrentResolutions: 2 },
  );
  const startedAt = Date.now();
  const slowPreviewExecute = slowTools[6].execute;
  assert.ok(slowPreviewExecute);
  const previewSlow = await slowPreviewExecute({
    slot: 2,
    patch: { species: "Whimsicott" },
  });
  fetches = gated.counts().started;
  const elapsed = Date.now() - startedAt;
  assert.ok(elapsed < 1000, `shared preview deadline should settle quickly, took ${elapsed}ms`);
  assert.ok(fetches <= 2, `preview inspections must share concurrency budget, started ${fetches}`);
  assert.equal(previewSlow.status, "preview");
  assert.equal((previewSlow.legality as { teamStatus: string }).teamStatus, "unknown");
  gated.releaseAll();
});

test("conditional Mega weather and speed stay out of base pair conflicts and bring-four scoring", async () => {
  const resolver = createFakeResolver();
  const charizardY = makeSlot("Charizard", {
    item: "Charizardite Y",
    ability: "Blaze",
    moves: ["Heat Wave", "Solar Beam", "Protect", "Air Slash"],
  });
  const pelipper = makeSlot("Pelipper", {
    ability: "Drizzle",
    moves: ["Hurricane", "Tailwind", "Weather Ball", "Protect"],
  });
  const weatherAnalysis = await analyzeTeamStructure(
    { roster: makeRoster([charizardY, pelipper]), battleFormat: "doubles" },
    { resolver },
  );
  const weatherMembers = weatherAnalysis.members as {
    species: string | null;
    weatherTypes: string[];
    conditionalMegaWeatherTypes: string[];
  }[];
  const charizardMember = weatherMembers.find((member) => member.species === "Charizard");
  assert.ok(charizardMember);
  assert.deepEqual(charizardMember.weatherTypes, []);
  assert.deepEqual(charizardMember.conditionalMegaWeatherTypes, ["Sun"]);
  const roles = weatherAnalysis.roleSummary as {
    species: string | null;
    roles: { role: string; evidence: string[]; conditional?: true }[];
  }[];
  const charizardRoles = roles.find((row) => row.species === "Charizard")?.roles ?? [];
  assert.ok(
    charizardRoles.some(
      (role) =>
        role.role === "weather_setter" &&
        role.conditional === true &&
        role.evidence.some((line) => /Drought.*conditional/i.test(line)),
    ),
  );
  const pair = (
    weatherAnalysis.pairEvidence as {
      kinds: string[];
      antiSynergyEvidence: string[];
      conditionalMegaWeatherNotes: string[];
    }[]
  ).find((entry) => entry.kinds.length > 0 || entry.conditionalMegaWeatherNotes.length > 0);
  assert.ok(pair);
  assert.ok(!pair.kinds.includes("weather_conflict"));
  assert.ok(!pair.antiSynergyEvidence.some((line) => /Weather conflict/i.test(line)));
  assert.ok(
    pair.conditionalMegaWeatherNotes.some((line) => /conditional Mega weather/i.test(line)),
  );

  const swampertMega = makeSlot("Swampert", {
    item: "Swampertite",
    ability: "Torrent",
    moves: ["Earthquake", "Waterfall", "Ice Punch", "Protect"],
  });
  const fourMembers = makeRoster([
    swampertMega,
    makeSlot("Venusaur"),
    makeSlot("Garchomp"),
    makeSlot("Incineroar"),
  ]);
  const bringFourAnalysis = await analyzeTeamStructure(
    { roster: fourMembers, battleFormat: "doubles" },
    { resolver },
  );
  const swampertRoles =
    (
      bringFourAnalysis.roleSummary as {
        species: string | null;
        roles: { role: string; evidence: string[]; conditional?: true }[];
      }[]
    ).find((row) => row.species === "Swampert")?.roles ?? [];
  assert.ok(
    swampertRoles.some(
      (role) =>
        role.role === "speed_control" &&
        role.conditional === true &&
        role.evidence.some((line) => /Swift Swim.*conditional/i.test(line)),
    ),
  );
  const { bringFour } = bringFourAnalysis.formatAnalysis as {
    bringFour: {
      topModes: { breakdown: { speedControlBonus: number }; caveats: string[] }[];
    };
  };
  assert.equal(bringFour.topModes[0].breakdown.speedControlBonus, 0);
  assert.ok(
    bringFour.topModes[0].caveats.some((line) => /Conditional Mega speed\/weather/i.test(line)),
  );
});

test("metagame limitation is explicit in tool description and returned metadata", async () => {
  const tools = createAdvisorServerTools(
    { roster: makeRoster([]), battleFormat: "doubles" },
    { resolver: createFakeResolver() },
  );
  assert.ok(tools[3].description.includes(metagameUsageLimitation));
  const unavailable = await getMetagameSnapshot(
    { battleFormat: "singles" },
    {},
    {
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch; throw must reject
      fetchImpl: (async () => {
        throw new TypeError("not called");
      }) as typeof fetch,
    },
  );
  assert.equal(unavailable.status, "unavailable");
  assert.ok(unavailable.meta.limitations.includes(metagameUsageLimitation));
});

test("deadline crossing inside pump settles every queued resolution as unavailable without hanging", async () => {
  const base = createFakeResolver();
  const pending: ((result: ResourceResolution<MoveEntry>) => void)[] = [];
  const controlled: ReferenceResolver = {
    ...base,
    resolveMove: () =>
      // eslint-disable-next-line promise/avoid-new -- deferred promise captures resolve for manual settlement
      new Promise<ResourceResolution<MoveEntry>>((resolve) => {
        pending.push(resolve);
      }),
  };
  let nowCalls = 0;
  let crossOnCall = Number.POSITIVE_INFINITY;
  const bounded = createBoundedReferenceResolver(controlled, {
    timeoutMs: 100,
    maxConcurrent: 1,
    now: () => {
      nowCalls += 1;
      return nowCalls >= crossOnCall ? 100 : 0;
    },
  });
  const first = bounded.resolveMove("Tailwind");
  const second = bounded.resolveMove("Protect");
  const third = bounded.resolveMove("Fake Out");
  for (let tick = 0; tick < 10 && pending.length === 0; tick += 1) {
    await Promise.resolve();
  }
  assert.equal(pending.length, 1);
  crossOnCall = nowCalls + 2; // finishTask check sees 0, following pump check sees deadline 100
  pending[0]?.({
    status: "ok",
    kind: "move",
    input: "Tailwind",
    canonicalName: "Tailwind",
    assetKey: "Tailwind",
    editorId: "tailwind",
    editorUrl: "https://pokeapi.co/api/v2/move/366/",
    entry: {
      type: "Flying",
      category: "Status",
      power: null,
      accuracy: null,
    },
  });
  let guard: ReturnType<typeof setTimeout> | undefined;
  // eslint-disable-next-line promise/avoid-new -- deferred timeout guard rejects if queued work hangs
  const guardPromise = new Promise<never>((_resolve, reject) => {
    guard = setTimeout(() => reject(new Error("queued resolution hung past deadline")), 100);
  });
  try {
    const results = await Promise.race([Promise.all([first, second, third]), guardPromise]);
    assert.equal(results[0]?.status, "ok");
    assert.equal(results[1]?.status, "resolution_unavailable");
    assert.equal(results[2]?.status, "resolution_unavailable");
    if (results[1]?.status === "resolution_unavailable") {
      assert.equal(results[1].reason, "resolution_deadline_exceeded");
    }
    if (results[2]?.status === "resolution_unavailable") {
      assert.equal(results[2].reason, "resolution_deadline_exceeded");
    }
  } finally {
    if (guard !== undefined) {
      clearTimeout(guard);
    }
  }
});
