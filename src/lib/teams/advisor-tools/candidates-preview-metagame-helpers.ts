import {
  canonicalSlot,
  createFakeResolver,
  makeRoster,
  makeSlot,
} from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

export const resolver = createFakeResolver();

export function doublesContext(roster = makeRoster([canonicalSlot(makeSlot("Venusaur"))])) {
  return { roster, battleFormat: "doubles" as const };
}
