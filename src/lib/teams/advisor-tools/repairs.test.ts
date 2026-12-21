import assert from "node:assert/strict";
import { test } from "node:test";
import type { RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import { lookupBattleData, getTypeMatchups } from "#vgclaw/lib/teams/advisor-tools/lookup.ts";
import { previewTeamChange } from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import { parsePikalyticsChampionsHtml } from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import { readBoundedResponseText } from "#vgclaw/lib/teams/advisor-tools/http-bounds.ts";
import {
  createDefaultPokeApiResolver,
  parsePokeApiResourceUrl,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import {
  dex,
  resolveNature,
  resolveSpecies,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { movesByKey, pokemonByKey } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  getTypeMultiplier,
  groupOffensive,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";
import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
  sampleHtmlPage,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

const resolver = createFakeResolver();

test("normalization resolves local species/nature ids and flags absent/unknown/credentialed references", async () => {
  const venusaur = resolveSpecies("venusaur");
  assert.equal(venusaur.status, "ok");
  if (venusaur.status === "ok") {
    assert.equal(venusaur.assetKey, "Venusaur");
    assert.equal(venusaur.dexId, "venusaur");
  }
  const alolan = resolveSpecies("ninetalesalola");
  assert.equal(alolan.status, "ok");
  if (alolan.status === "ok") {
    assert.equal(alolan.assetKey, "Ninetales-Alola");
  }
  const indeedee = resolveSpecies("indeedeef");
  assert.equal(indeedee.status, "ok");
  if (indeedee.status === "ok") {
    assert.equal(indeedee.assetKey, "Indeedee-F");
  }
  const mega = resolveSpecies("Mega Venusaur");
  assert.equal(mega.status, "ok");
  if (mega.status === "ok") {
    assert.equal(mega.isMegaForm, true);
  }
  const absent = resolveSpecies("Mewtwo");
  assert.equal(absent.status, "not_in_reference_snapshot");
  assert.equal(resolveSpecies("Not A Pokemon").status, "unknown_reference");
  assert.equal(
    resolveSpecies("https://user:pass@pokeapi.co/api/v2/pokemon/25/").status,
    "unknown_reference",
  );
  assert.equal(resolveSpecies("https://pokeapi.co/api/v2/pokemon/25/").status, "unknown_reference");
  assert.equal(resolveNature("Timid").status, "ok");
  assert.equal(resolveNature("Not A Nature").status, "unknown_reference");

  const numericItem = await resolver.resolveItem("https://pokeapi.co/api/v2/item/211/");
  assert.equal(numericItem.status, "ok");
  if (numericItem.status === "ok") {
    assert.equal(numericItem.canonicalName, "Leftovers");
    assert.equal(numericItem.editorId, "leftovers");
    assert.equal(numericItem.editorUrl, "https://pokeapi.co/api/v2/item/211/");
  }
  const slugMove = await resolver.resolveMove("https://pokeapi.co/api/v2/move/close-combat/");
  assert.equal(slugMove.status, "ok");
  if (slugMove.status === "ok") {
    assert.equal(slugMove.canonicalName, "Close Combat");
    assert.equal(slugMove.editorId, "closecombat");
    assert.equal(slugMove.editorUrl, "https://pokeapi.co/api/v2/move/close-combat/");
  }
  const credential = await resolver.resolveItem("https://user:pass@pokeapi.co/api/v2/item/211/");
  assert.equal(credential.status, "unknown_reference");
  assert.equal(parsePokeApiResourceUrl("https://user:pass@pokeapi.co/api/v2/item/211/"), null);
});

test("type chart sparse neutral defaults, dual multipliers, and ability immunity separation work", async () => {
  assert.equal(getTypeMultiplier("Normal", "Electric"), 1);
  assert.equal(getTypeMultiplier("Normal", "Ghost"), 0);
  const fireFlying = getDefensiveMultipliers(["Fire", "Flying"]).byType;
  assert.equal(fireFlying.Rock, 4);
  assert.equal(fireFlying.Ground, 0);
  const matchups = await getTypeMatchups({ species: "Rotom", ability: "Levitate" }, resolver);
  assert.equal(matchups.status, "ok");
  const defensive = matchups.defensive as { byType: Record<string, number> };
  assert.equal(defensive.byType.Ground, 2);
  const immunities = matchups.abilityImmunities as {
    ability: string;
    immuneTypes: string[];
    caveats: string[];
  }[];
  assert.equal(immunities[0].ability, "Levitate");
  assert.deepEqual(immunities[0].immuneTypes, ["Ground"]);
  assert.ok(immunities[0].caveats.length > 0);
});

test("offensive multipliers do not clamp resisted or immune coverage to neutral", () => {
  const fire = getOffensiveMultipliers(["Fire"]);
  assert.equal(fire.coverageStatus, "computed");
  assert.equal(fire.byType.Water, 0.5);
  assert.equal(fire.byType.Grass, 2);
  const normal = getOffensiveMultipliers(["Normal"]);
  assert.equal(normal.byType.Ghost, 0);
  const combined = getOffensiveMultipliers(["Fire", "Water"]);
  assert.equal(combined.byType.Rock, 2);
  assert.equal(combined.byType.Water, 0.5);
  const normalFighting = getOffensiveMultipliers(["Normal", "Fighting"]);
  assert.equal(normalFighting.byType.Ghost, 0);
  const empty = getOffensiveMultipliers([]);
  assert.equal(empty.coverageStatus, "unknown_no_known_attack_types");
  assert.deepEqual(empty.byType, {});
  assert.deepEqual(groupOffensive(empty.byType), {
    superEffective: [],
    resisted: [],
    immune: [],
    neutral: [],
  });
  const unknown = getOffensiveMultipliers(["NotAType"]);
  assert.equal(unknown.coverageStatus, "unknown_no_known_attack_types");
  assert.deepEqual(unknown.unknownTypes, ["NotAType"]);
});

test("lookup_battle_data search mode filters Ice learners, special Ice moves, limits, and unknown filters", async () => {
  const iceLearners = await lookupBattleData(
    { kind: "species", learnsMove: "Ice Beam", limit: 5 },
    resolver,
  );
  assert.equal(iceLearners.status, "search_results");
  const learnerResults = iceLearners.results as {
    kind: string;
    canonicalName: string;
    regulationCheck: { membershipInReferenceSnapshotTags: string };
  }[];
  assert.ok(learnerResults.length > 0 && learnerResults.length <= 5);
  for (const result of learnerResults) {
    assert.equal(result.kind, "species");
    assert.ok(pokemonByKey[result.canonicalName].moves.includes("Ice Beam"));
    assert.ok(!("moves" in result));
  }

  const specialIce = await lookupBattleData(
    { kind: "move", types: ["Ice"], category: "Special", limit: 5 },
    resolver,
  );
  assert.equal(specialIce.status, "search_results");
  const iceMoves = specialIce.results as {
    kind: string;
    canonicalName: string;
    type: string;
    category: string;
  }[];
  assert.ok(iceMoves.length > 0 && iceMoves.length <= 5);
  for (const result of iceMoves) {
    assert.equal(result.type, "Ice");
    assert.equal(result.category, "Special");
    assert.ok(movesByKey[result.canonicalName]);
  }

  const limited = await lookupBattleData({ kind: "species", query: "a", limit: 2 }, resolver);
  assert.equal(limited.status, "search_results");
  assert.equal(limited.limit, 2);
  assert.equal((limited.results as unknown[]).length <= 2, true);
  assert.equal(limited.resultCount, 2);
  assert.equal(limited.truncated, true);
  assert.ok((limited.totalMatched as number) > 2);

  const filteredRegulation = await lookupBattleData(
    { kind: "species", learnsMove: "Ice Beam", regulation: "M-A", limit: 5 },
    resolver,
  );
  assert.equal(filteredRegulation.status, "unknown_regulation");
  assert.deepEqual(filteredRegulation.knownSnapshotRegulations, []);
  assert.deepEqual(filteredRegulation.results, []);
  const movesWithRegulation = await lookupBattleData(
    { kind: "move", types: ["Ice"], category: "Special", regulation: "M-A", limit: 2 },
    resolver,
  );
  assert.equal(movesWithRegulation.status, "unknown_regulation");
  assert.deepEqual(movesWithRegulation.results, []);
  const unknownRegulation = await lookupBattleData(
    { kind: "species", learnsMove: "Ice Beam", regulation: "M-Z" },
    resolver,
  );
  assert.equal(unknownRegulation.status, "unknown_regulation");
  assert.deepEqual(unknownRegulation.results, []);

  const badType = await lookupBattleData({ kind: "move", types: ["Faketype"] }, resolver);
  assert.equal(badType.status, "unknown_reference");
  const badMove = await lookupBattleData({ kind: "species", learnsMove: "Not A Move" }, resolver);
  assert.equal(badMove.status, "unknown_reference");
  const badAbility = await lookupBattleData(
    { kind: "species", ability: "Not An Ability" },
    resolver,
  );
  assert.equal(badAbility.status, "unknown_reference");
  const badCategory = await lookupBattleData({ kind: "species", category: "Special" }, resolver);
  assert.equal(badCategory.status, "invalid_input");
  const badKindType = await lookupBattleData({ kind: "ability", types: ["Ice"] }, resolver);
  assert.equal(badKindType.status, "invalid_input");
  const emptySearch = await lookupBattleData({ limit: 3 }, resolver);
  assert.equal(emptySearch.status, "invalid_input");

  const exact = await lookupBattleData({ query: "Sitrus Berry", kind: "item" }, resolver);
  assert.equal(exact.status, "found");
  if (exact.status === "found") {
    assert.equal(exact.canonicalName, "Sitrus Berry");
    const data = exact.data as { editorId?: string; editorUrl?: string };
    assert.equal(data.editorId, "sitrusberry");
    assert.equal(data.editorUrl, "https://pokeapi.co/api/v2/item/sitrus-berry/");
  }
  const exactRegulation = await lookupBattleData(
    { query: "Venusaur", kind: "species", regulation: "M-A" },
    resolver,
  );
  assert.equal(exactRegulation.status, "found");
  if (exactRegulation.status === "found") {
    const regulationCheck = exactRegulation.regulationCheck as {
      requestedTagKnownInSnapshot: boolean;
      membershipInReferenceSnapshotTags: string;
      currentRegulationValidity: string;
    };
    assert.equal(regulationCheck.requestedTagKnownInSnapshot, false);
    assert.equal(regulationCheck.membershipInReferenceSnapshotTags, "unknown_tag");
    assert.equal(regulationCheck.currentRegulationValidity, "unknown");
  }
});

test("get_type_matchups team mode analyzes bound roster profiles and preserves unknown coverage", async () => {
  const roster = makeRoster([
    makeSlot("Venusaur", { moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"] }),
    {
      ...makeSlot("Whimsicott"),
      moves: [{ id: "https://evil.example/api/v2/move/182/" }, null, null, null],
    },
  ]);
  const team = await getTypeMatchups({}, resolver, roster);
  assert.equal(team.status, "ok");
  assert.equal(team.mode, "team_roster");
  const members = team.members as {
    slot: number;
    defensive: { byType: Record<string, number> } | null;
    abilityImmunities: unknown[];
    confirmedDamagingMoves: unknown[];
    moveCoverage: { coverageStatus: string };
  }[];
  assert.equal(members.length, 2);
  assert.equal(members[0].defensive?.byType.Fire, 2);
  assert.ok(members[0].confirmedDamagingMoves.length > 0);
  assert.equal(members[1].moveCoverage.coverageStatus, "unknown_no_resolved_damaging_moves");
  const unknownReferences = team.unknownReferences as { slot: number; field: string }[];
  assert.ok(unknownReferences.some((ref) => ref.slot === 2 && ref.field === "moves[1]"));

  const emptyTeam = await getTypeMatchups({}, resolver, makeRoster([]));
  assert.equal(emptyTeam.status, "ok");
  assert.equal(emptyTeam.mode, "team_roster");
  assert.equal((emptyTeam.members as unknown[]).length, 0);

  const specific = await getTypeMatchups({ species: "Venusaur" }, resolver, roster);
  assert.equal(specific.status, "ok");
  assert.equal(specific.mode, "specific");
  const noContext = await getTypeMatchups({}, resolver);
  assert.equal(noContext.status, "invalid_input");

  const unresolvedMoves = await getTypeMatchups(
    { types: ["Fire"], moves: ["Not A Move"] },
    resolver,
    roster,
  );
  assert.equal(unresolvedMoves.status, "ok");
  const coverage = unresolvedMoves.combinedMoveCoverage as {
    coverageStatus: string;
    byType: Record<string, number>;
  };
  assert.equal(coverage.coverageStatus, "unknown_no_known_attack_types");
  assert.deepEqual(coverage.byType, {});
  const unresolved = unresolvedMoves.unknownReferences as { reference: string }[];
  assert.ok(unresolved.some((ref) => ref.reference === "Not A Move"));
});

test("preview species replacement resets the slot then applies explicit patch fields and diff", async () => {
  const populated = {
    ...canonicalSlot(
      makeSlot("Venusaur", {
        moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"],
        nature: "timid",
        points: { hp: 32, atk: 32, def: 2 },
      }),
    ),
    nickname: "V-Max",
    gender: "N" as const,
    shiny: true,
  };
  const context = { roster: makeRoster([populated]), battleFormat: "doubles" as const };
  const originalJson = JSON.stringify(context.roster);

  const replaceOnly = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Whimsicott" } },
    { resolver },
  );
  assert.equal(replaceOnly.status, "preview");
  assert.equal(replaceOnly.slotReset, true);
  const slotAfter = replaceOnly.slotAfter as NonNullable<RosterSlot>;
  assert.equal(slotAfter.id, "whimsicott");
  assert.equal(slotAfter.ability, null);
  assert.equal(slotAfter.item, null);
  assert.deepEqual(slotAfter.moves, [null, null, null, null]);
  assert.equal(slotAfter.nature, "hardy");
  assert.equal(slotAfter.nickname, "");
  assert.equal(slotAfter.gender, dex.species.get("whimsicott").gender ?? null);
  assert.equal(slotAfter.shiny, false);
  assert.equal(slotAfter.hp, 0);
  assert.equal(slotAfter.atk, 0);
  assert.equal(slotAfter.def, 0);
  const clearDiff = replaceOnly.diff as { field: string; after: unknown }[];
  for (const field of [
    "ability",
    "item",
    "moves[1]",
    "moves[2]",
    "moves[3]",
    "moves[4]",
    "nature",
    "nickname",
    "shiny",
    "points.hp",
    "points.atk",
    "points.def",
  ]) {
    assert.ok(
      clearDiff.some((change) => change.field === field),
      `replacement diff should include ${field}`,
    );
  }
  assert.equal(JSON.stringify(context.roster), originalJson);

  const explicitAfterReset = await previewTeamChange(
    context,
    {
      slot: 1,
      patch: {
        species: "Whimsicott",
        ability: "Prankster",
        item: "Focus Sash",
        move: { index: 1, id: "Tailwind" },
        nature: "Timid",
        points: { hp: 32, spe: 32, def: 2 },
      },
    },
    { resolver },
  );
  assert.equal(explicitAfterReset.status, "preview");
  assert.equal(explicitAfterReset.slotReset, true);
  const patchedSlot = explicitAfterReset.slotAfter as NonNullable<RosterSlot>;
  assert.equal(patchedSlot.id, "whimsicott");
  assert.equal(patchedSlot.ability?.id, "prankster");
  assert.equal(patchedSlot.item?.id, "focussash");
  assert.equal(patchedSlot.moves[0]?.id, "tailwind");
  assert.equal(patchedSlot.moves[1], null);
  assert.equal(patchedSlot.nature, "timid");
  assert.equal(patchedSlot.hp, 32);
  assert.equal(patchedSlot.spe, 32);
  assert.equal(patchedSlot.def, 2);
  const explicitDiff = explicitAfterReset.diff as { field: string; after: unknown }[];
  assert.ok(explicitDiff.some((change) => change.field === "moves[2]" && change.after === null));
  assert.ok(
    explicitDiff.some((change) => change.field === "ability" && change.after === "prankster"),
  );
  const explicitLegality = explicitAfterReset.legality as {
    teamStatus: string;
    summary: { errors: number };
  };
  assert.equal(explicitLegality.summary.errors, 0);
  assert.equal(explicitLegality.teamStatus, "partial_valid");

  const sameSpecies = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Venusaur", nature: "bold" } },
    { resolver },
  );
  assert.equal(sameSpecies.status, "preview");
  assert.equal(sameSpecies.slotReset, false);
  const sameSlot = sameSpecies.slotAfter as NonNullable<RosterSlot>;
  assert.equal(sameSlot.ability?.id, populated.ability?.id);
  assert.equal(sameSlot.item?.id, populated.item?.id);
  assert.deepEqual(sameSlot.moves, populated.moves);
  assert.equal(sameSlot.hp, 32);
  assert.equal(sameSlot.atk, 32);
  assert.equal(sameSlot.def, 2);
  assert.equal(sameSlot.nature, "bold");
  assert.deepEqual(
    (sameSpecies.diff as { field: string }[]).map((change) => change.field),
    ["nature"],
  );
  assert.equal(JSON.stringify(context.roster), originalJson);

  const resetClearsOldBudget = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Whimsicott" } },
    { resolver },
  );
  assert.equal(resetClearsOldBudget.status, "preview");
  const overResetBudget = await previewTeamChange(
    context,
    { slot: 1, patch: { species: "Whimsicott", points: { hp: 32, atk: 32, def: 3 } } },
    { resolver },
  );
  assert.equal(overResetBudget.status, "rejected");
  assert.equal(overResetBudget.reason, "invalid_point_budget");
});

test("bounded reader handles chunked oversize and PokeAPI resolver handles null/wrong-shape/oversize", async () => {
  let cancelled = false;
  const chunk = new Uint8Array(6).fill(49);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(chunk);
      controller.enqueue(chunk);
      controller.enqueue(chunk);
      controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  const chunked = new Response(stream, { status: 200, headers: { "content-type": "text/plain" } });
  const bounded = await readBoundedResponseText(chunked, 10);
  assert.equal(bounded.status, "too_large");
  assert.equal(cancelled, true);

  const nullResolver = createDefaultPokeApiResolver({
    fetchImpl: (() =>
      Promise.resolve(
        new Response("null", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )) as typeof fetch,
  });
  const nullBody = await nullResolver({
    kind: "item",
    locator: { type: "slug", slug: "sitrus-berry" },
  });
  assert.equal(nullBody.status, "unavailable");
  if (nullBody.status === "unavailable") {
    assert.equal(nullBody.reason, "unexpected_response_shape");
  }

  const arrayResolver = createDefaultPokeApiResolver({
    fetchImpl: (() =>
      Promise.resolve(
        new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )) as typeof fetch,
  });
  const arrayBody = await arrayResolver({
    kind: "move",
    locator: { type: "slug", slug: "protect" },
  });
  assert.equal(arrayBody.status, "unavailable");
  if (arrayBody.status === "unavailable") {
    assert.equal(arrayBody.reason, "unexpected_response_shape");
  }

  const wrongShapeResolver = createDefaultPokeApiResolver({
    fetchImpl: (() =>
      Promise.resolve(
        Response.json(
          { id: "135", name: "sitrus-berry" },
          {
            status: 200,
          },
        ),
      )) as typeof fetch,
  });
  const wrongShape = await wrongShapeResolver({
    kind: "item",
    locator: { type: "slug", slug: "sitrus-berry" },
  });
  assert.equal(wrongShape.status, "unavailable");
  if (wrongShape.status === "unavailable") {
    assert.equal(wrongShape.reason, "unexpected_response_shape");
  }

  const invalidJsonResolver = createDefaultPokeApiResolver({
    fetchImpl: (() => Promise.resolve(new Response("{bad", { status: 200 }))) as typeof fetch,
  });
  const invalidJson = await invalidJsonResolver({
    kind: "item",
    locator: { type: "slug", slug: "sitrus-berry" },
  });
  assert.equal(invalidJson.status, "unavailable");
  if (invalidJson.status === "unavailable") {
    assert.equal(invalidJson.reason, "invalid_json");
  }

  const oversizedResolver = createDefaultPokeApiResolver({
    // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
    fetchImpl: (async () => {
      const big = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(150_000).fill(97));
          controller.enqueue(new Uint8Array(150_000).fill(97));
          controller.close();
        },
      });
      return new Response(big, { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  });
  const oversized = await oversizedResolver({
    kind: "move",
    locator: { type: "slug", slug: "protect" },
  });
  assert.equal(oversized.status, "unavailable");
  if (oversized.status === "unavailable") {
    assert.equal(oversized.reason, "response_too_large");
  }

  let invalidFetched = false;
  const credentialResolver = createDefaultPokeApiResolver({
    // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
    fetchImpl: (async () => {
      invalidFetched = true;
      return new Response("{}", { status: 200 });
    }) as typeof fetch,
  });
  const credential = await credentialResolver({
    kind: "item",
    locator: { type: "url", url: "https://user:pass@pokeapi.co/api/v2/item/211/" },
  });
  assert.equal(credential.status, "invalid");
  assert.equal(invalidFetched, false);
});

test("Pikalytics parser safely decodes entities and rejects impossible percentages", () => {
  const invalidEntityPage = sampleHtmlPage().replace(
    '<span class="home-card-name">Rillaboom</span>',
    '<span class="home-card-name">&#x110000;Rillaboom</span>',
  );
  const decoded = parsePikalyticsChampionsHtml(invalidEntityPage, 1);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.entries.length, 1);
    assert.ok(decoded.entries[0].speciesName.includes("Rillaboom"));
    assert.ok(decoded.entries[0].speciesName.includes("\uFFFD"));
  }
  const badPercentPage = sampleHtmlPage()
    .replace('data-usage="53.0"', 'data-usage="150"')
    .replace('data-win="50.7"', 'data-win="120"');
  const bounded = parsePikalyticsChampionsHtml(badPercentPage, 5);
  assert.equal(bounded.ok, true);
  if (bounded.ok) {
    assert.equal(
      bounded.entries.some((entry) => entry.speciesName === "Rillaboom"),
      false,
    );
    const sneasler = bounded.entries.find((entry) => entry.speciesName === "Sneasler");
    assert.ok(sneasler);
    assert.equal(sneasler.winPercent, null);
  }
  const allInvalid = parsePikalyticsChampionsHtml(
    sampleHtmlPage().replaceAll(/data-usage="[^"]*"/g, 'data-usage="150"'),
    5,
  );
  assert.equal(allInvalid.ok, false);
});

test("advisor tool registry attaches distinct teamSnapshotId, uses injected pokeApiResolver, and supports team matchup defaults", async () => {
  const roster = makeRoster([canonicalSlot(makeSlot("Venusaur"))]);
  const toolsA = createAdvisorServerTools({ roster, battleFormat: "singles" }, { resolver });
  const toolsSame = createAdvisorServerTools(
    { roster: structuredClone(roster), battleFormat: "singles" },
    { resolver },
  );
  const modifiedRoster = makeRoster([canonicalSlot(makeSlot("Venusaur", { points: { hp: 1 } }))]);
  const toolsChanged = createAdvisorServerTools(
    { roster: modifiedRoster, battleFormat: "singles" },
    { resolver },
  );
  const toolsFormatChanged = createAdvisorServerTools(
    { roster, battleFormat: "doubles" },
    { resolver },
  );

  const runTool = async (
    tools: ReturnType<typeof createAdvisorServerTools>,
    index: number,
    input: unknown,
  ): Promise<Record<string, unknown>> => {
    const { execute } = tools[index];
    assert.ok(execute !== undefined);
    return (await execute(input as never)) as Record<string, unknown>;
  };
  const metaOf = (result: Record<string, unknown>) =>
    result.meta as { teamSnapshotId: string; snapshotId: string };

  const lookupResult = await runTool(toolsA, 0, { query: "Venusaur", kind: "species" });
  const legalityResult = await runTool(toolsA, 1, {});
  const typeTeamResult = await runTool(toolsA, 2, {});
  const metagameResult = await runTool(toolsA, 3, { limit: 2 });
  const analysisResult = await runTool(toolsA, 4, {});
  const candidatesResult = await runTool(toolsA, 5, { slot: 2, types: ["Grass"] });
  const previewResult = await runTool(toolsA, 6, { slot: 2, patch: { species: "Whimsicott" } });
  const results = [
    lookupResult,
    legalityResult,
    typeTeamResult,
    metagameResult,
    analysisResult,
    candidatesResult,
    previewResult,
  ];
  const teamIds = results.map((result) => metaOf(result).teamSnapshotId);
  const datasetIds = results.map((result) => metaOf(result).snapshotId);
  assert.ok(teamIds.every((id) => id.startsWith("team-")));
  assert.equal(new Set(teamIds).size, 1);
  assert.equal(new Set(datasetIds).size, 1);
  assert.notEqual(teamIds[0], datasetIds[0]);
  assert.equal(typeTeamResult.mode, "team_roster");
  assert.equal(metagameResult.status, "unavailable");

  const sameId = metaOf(await runTool(toolsSame, 1, {})).teamSnapshotId;
  const changedId = metaOf(await runTool(toolsChanged, 1, {})).teamSnapshotId;
  const formatChangedId = metaOf(await runTool(toolsFormatChanged, 3, { limit: 1 })).teamSnapshotId;
  assert.equal(sameId, teamIds[0]);
  assert.notEqual(changedId, teamIds[0]);
  assert.notEqual(formatChangedId, teamIds[0]);
  assert.equal(metaOf(await runTool(toolsChanged, 1, {})).snapshotId, datasetIds[0]);

  let injectedCalled = false;
  const injectedTools = createAdvisorServerTools(
    { roster, battleFormat: "singles" },
    {
      // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
      pokeApiResolver: async (request) => {
        injectedCalled = true;
        if (request.kind === "ability") {
          return {
            status: "ok",
            kind: "ability",
            name: "prankster",
            id: 158,
            canonicalUrl: "https://pokeapi.co/api/v2/ability/158/",
          };
        }
        return { status: "not_found" };
      },
    },
  );
  const preview = await runTool(injectedTools, 6, { slot: 1, patch: { ability: "Prankster" } });
  assert.equal(preview.status, "preview");
  const slotAfter = preview.slotAfter as { ability: { id: string } | null };
  assert.equal(slotAfter.ability?.id, "prankster");
  assert.equal(injectedCalled, true);
});
