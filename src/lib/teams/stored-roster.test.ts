import assert from "node:assert/strict";
import { test } from "node:test";
import type { PokeApiResourceResolver } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import { getRosterReference, isRosterId } from "#vgclaw/lib/teams/identifiers.ts";
import { rosterSchema } from "#vgclaw/lib/teams/roster.ts";
import { maxNotesLength, notesSchema } from "#vgclaw/lib/teams/notes.ts";
import { exportRoster, importRoster } from "#vgclaw/lib/teams/showdown.ts";
import {
  normalizeStoredRoster,
  RosterNormalizationError,
} from "#vgclaw/lib/teams/stored-roster.ts";

// eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
const noNetwork: PokeApiResourceResolver = async () => {
  assert.fail("Canonical rosters and named URLs must not need network access.");
};

test("Pokemon notes survive validated JSON storage and legacy-reference normalization", async () => {
  const roster = importRoster("Feraligatr");
  roster[0]!.notes = "  Late-game cleaner.\nKeep healthy for priority. 📝  ";
  roster[0]!.item = { id: "https://pokeapi.co/api/v2/item/leftovers/" };
  /* eslint-disable unicorn/prefer-structured-clone -- deliberately round-trips through JSON to simulate stored data */
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone -- deliberately round-trips through JSON to simulate stored data
  const loaded = await normalizeStoredRoster(JSON.parse(JSON.stringify(roster)), noNetwork);
  /* eslint-enable unicorn/prefer-structured-clone */
  assert.equal(loaded[0]?.notes, roster[0]!.notes);
  assert.equal(loaded[0]?.item?.id, "leftovers");
  assert.equal(rosterSchema.parse(loaded)[0]?.notes, roster[0]!.notes);
  loaded[0]!.notes = "";
  assert.equal(rosterSchema.parse(loaded)[0]?.notes, "");
  delete loaded[0]!.notes;
  assert.equal(rosterSchema.safeParse(loaded).success, true, "Old teams remain readable.");
});

test("team and Pokemon notes share a length limit and reject malformed values", () => {
  assert.equal(notesSchema.safeParse("").success, true);
  assert.equal(notesSchema.safeParse("x".repeat(maxNotesLength)).success, true);
  assert.equal(notesSchema.safeParse("x".repeat(maxNotesLength + 1)).success, false);
  assert.equal(notesSchema.safeParse(null).success, false);
  const roster = importRoster("Feraligatr");
  roster[0]!.notes = "x".repeat(maxNotesLength + 1);
  assert.equal(rosterSchema.safeParse(roster).success, false);
  assert.equal(
    rosterSchema.safeParse([{ ...roster[0], notes: 42 }, ...Array.from({ length: 5 }, () => null)])
      .success,
    false,
  );
});

test("named identifiers allow numeric prefixes but reject provider IDs and URLs", () => {
  assert.equal(isRosterId("10000000voltthunderbolt"), true);
  for (const value of [
    "",
    "125",
    "Sheer Force",
    "sheer-force",
    "https://pokeapi.co/api/v2/item/211/",
  ]) {
    assert.equal(isRosterId(value), false);
  }
});

test("canonical roster state survives persistence and reload without changing stats", async () => {
  const roster = importRoster(
    "Feraligatr @ Leftovers\nAbility: Sheer Force\nEVs: 4 HP / 252 Atk / 252 Spe\nAdamant Nature\n- Waterfall",
  );
  /* eslint-disable unicorn/prefer-structured-clone -- deliberately round-trips through JSON to simulate persistence and reload */
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone -- deliberately round-trips through JSON to simulate persistence and reload
  const saved = JSON.parse(JSON.stringify(roster));
  /* eslint-enable unicorn/prefer-structured-clone */
  const loaded = await normalizeStoredRoster(saved, noNetwork);
  assert.deepEqual(loaded, roster);
  assert.notEqual(loaded, roster);
  assert.equal(loaded[0]?.atk, 32);
  assert.deepEqual(importRoster(exportRoster(loaded)), roster);
});

test("legacy numeric URLs resolve through PokeAPI names, never Dex numbers", async () => {
  const roster = importRoster("Feraligatr\n- Waterfall");
  assert.ok(roster[0]);
  roster[0].ability = { id: "https://pokeapi.co/api/v2/ability/125/" };
  roster[0].item = { id: "https://pokeapi.co/api/v2/item/211/" };
  roster[0].moves[0] = { id: "https://pokeapi.co/api/v2/move/127/" };
  const original = structuredClone(roster);
  const calls: string[] = [];
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const resolver: PokeApiResourceResolver = async ({ kind, locator }) => {
    assert.equal(locator.type, "url");
    const resources = {
      ability: { name: "sheer-force", id: 125 },
      item: { name: "leftovers", id: 211 },
      move: { name: "waterfall", id: 127 },
    };
    const resource = resources[kind];
    calls.push(kind);
    return {
      status: "ok",
      kind,
      ...resource,
      canonicalUrl: `https://pokeapi.co/api/v2/${kind}/${resource.id}/`,
    };
  };
  const loaded = await normalizeStoredRoster(roster, resolver);
  assert.equal(loaded[0]?.ability?.id, "sheerforce");
  assert.equal(loaded[0]?.item?.id, "leftovers");
  assert.equal(loaded[0]?.moves[0]?.id, "waterfall");
  assert.deepEqual(calls.sort(), ["ability", "item", "move"]);
  assert.deepEqual(roster, original, "Loading must not overwrite the saved source.");
  assert.match(exportRoster(loaded), /@ Leftovers/);
  assert.equal(rosterSchema.safeParse(roster).success, false, "New writes must reject URLs.");
  assert.equal(rosterSchema.safeParse(loaded).success, true);
});

test("canonical references stay editable when the current reference data does not know them", async () => {
  const roster = importRoster("Feraligatr");
  assert.ok(roster[0]);
  roster[0].id = "unavailablespecies";
  roster[0].nature = "unavailablenature";
  roster[0].ability = { id: "unavailableability" };
  roster[0].item = { id: "unavailableitem" };
  roster[0].moves[0] = { id: "unavailablemove" };
  assert.equal(rosterSchema.safeParse(roster).success, true);
  assert.deepEqual(await normalizeStoredRoster(roster, noNetwork), roster);
});

test("named legacy URLs and display names normalize locally", async () => {
  const roster = importRoster("Feraligatr");
  assert.ok(roster[0]);
  roster[0].ability = { id: "https://pokeapi.co/api/v2/ability/sheer-force/" };
  roster[0].item = { id: "https://pokeapi.co/api/v2/item/leftovers/" };
  roster[0].moves[0] = { id: "Ice Punch" };
  const loaded = await normalizeStoredRoster(roster, noNetwork);
  assert.equal(loaded[0]?.ability?.id, "sheerforce");
  assert.equal(loaded[0]?.item?.id, "leftovers");
  assert.equal(loaded[0]?.moves[0]?.id, "icepunch");
  assert.deepEqual(getRosterReference("item", "never-melt-ice"), {
    id: "nevermeltice",
    name: "Never-Melt Ice",
  });
});

test("unresolved or unsafe saved references fail without clearing or fetching arbitrary URLs", async () => {
  const roster = importRoster("Feraligatr");
  assert.ok(roster[0]);
  let lookups = 0;
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const unexpectedLookup: PokeApiResourceResolver = async () => {
    lookups++;
    return { status: "not_found" };
  };
  for (const id of [
    "Not An Item",
    "https://example.com/item/211/",
    "https://pokeapi.co/api/v2/move/127/",
    "https://pokeapi.co/api/v2/item/211/?redirect=1",
  ]) {
    roster[0].item = { id };
    const original = structuredClone(roster);
    await assert.rejects(() => normalizeStoredRoster(roster, unexpectedLookup), {
      name: "Error",
      message: /Slot 1: unable to resolve the saved held item/,
    });
    assert.deepEqual(roster, original);
  }
  assert.equal(lookups, 0, "Unsafe or unknown named references must not trigger lookups.");

  roster[0].item = { id: "https://pokeapi.co/api/v2/item/211/" };
  await assert.rejects(
    // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
    () => normalizeStoredRoster(roster, async () => ({ status: "unavailable", reason: "timeout" })),
    RosterNormalizationError,
  );
  await assert.rejects(() => normalizeStoredRoster([]), RosterNormalizationError);
});

test("normalization failures keep a conservative message and expose the underlying cause", async () => {
  const unknownRoster = importRoster("Feraligatr");
  assert.ok(unknownRoster[0]);
  unknownRoster[0].item = { id: "Not An Item" };
  const networkRoster = importRoster("Feraligatr");
  assert.ok(networkRoster[0]);
  networkRoster[0].item = { id: "https://pokeapi.co/api/v2/item/211/" };

  const catchFailure = async (
    roster: typeof unknownRoster,
    resolver?: PokeApiResourceResolver,
  ): Promise<RosterNormalizationError> => {
    try {
      await normalizeStoredRoster(roster, resolver);
      assert.fail("Expected roster normalization to reject.");
    } catch (error) {
      assert.ok(error instanceof RosterNormalizationError);
      return error;
    }
  };

  const unknownError = await catchFailure(unknownRoster);
  assert.equal(unknownError.name, "Error");
  assert.match(unknownError.message, /Slot 1: unable to resolve the saved held item/);
  assert.ok(unknownError.cause instanceof Error);
  assert.equal(unknownError.cause.message, "Unknown saved reference.");

  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const networkDown: PokeApiResourceResolver = async () => {
    throw new Error("network down");
  };
  const networkError = await catchFailure(networkRoster, networkDown);
  assert.equal(networkError.name, "Error");
  assert.match(networkError.message, /Slot 1: unable to resolve the saved held item/);
  assert.ok(networkError.cause instanceof Error);
  assert.equal(networkError.cause.message, "network down");
  assert.notEqual(
    unknownError.cause instanceof Error ? unknownError.cause.message : null,
    networkError.cause instanceof Error ? networkError.cause.message : null,
  );
});

test("repeated legacy URLs share one lookup while preserving move positions", async () => {
  const roster = importRoster("Feraligatr\n- Waterfall");
  assert.ok(roster[0]);
  const id = "https://pokeapi.co/api/v2/move/127/";
  roster[0].moves = [{ id }, null, { id }, null];
  let calls = 0;
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const loaded = await normalizeStoredRoster(roster, async () => {
    calls++;
    return { status: "ok", kind: "move", name: "waterfall", id: 127, canonicalUrl: id };
  });
  assert.equal(calls, 1);
  assert.deepEqual(loaded[0]?.moves, [{ id: "waterfall" }, null, { id: "waterfall" }, null]);
});
