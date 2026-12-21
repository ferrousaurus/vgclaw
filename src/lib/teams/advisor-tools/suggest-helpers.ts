import assert from "node:assert/strict";
import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

export const resolver = createFakeResolver();

export type MoveTuple = [string | null, string | null, string | null, string | null];

export function moveIds(slot: NonNullable<ReturnType<typeof makeSlot>>): MoveTuple {
  return slot.moves.map((move) => move?.id ?? null) as MoveTuple;
}

export function doublesContext(
  roster = makeRoster([
    canonicalSlot(
      makeSlot("Venusaur", {
        ability: "Overgrow",
        item: "Leftovers",
        moves: ["Protect", "Sludge Bomb", "Giga Drain", "Sleep Powder"],
        nature: "Modest",
        points: { hp: 2, spa: 32 },
      }),
    ),
  ]),
) {
  return { roster, battleFormat: "doubles" as const };
}

export function whimsicottSlot() {
  return canonicalSlot(makeSlot("Whimsicott"));
}

export function assertRejectedShape(result: Record<string, unknown>) {
  assert.deepEqual(Object.keys(result).sort(), ["message", "status", "version"]);
  assert.equal(result.version, 1);
  assert.equal(result.status, "rejected");
  assert.equal(typeof result.message, "string");
  assert.ok((result.message as string).length > 0);
}
