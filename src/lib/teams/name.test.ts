import assert from "node:assert/strict";
import { test } from "node:test";
import { maxTeamNameLength, teamNameSchema } from "#vgclaw/lib/teams/name.ts";

test("team names preserve spelling, case, and whitespace", () => {
  const name = "  Pikachu & friends ⚡  ";
  assert.equal(teamNameSchema.parse(name), name);
});

test("team names can be cleared or use the full length limit", () => {
  assert.equal(teamNameSchema.parse(""), "");
  const name = "a".repeat(maxTeamNameLength);
  assert.equal(teamNameSchema.parse(name), name);
});

test("team names reject non-text values and names beyond the limit", () => {
  for (const name of [undefined, null, 123, "a".repeat(maxTeamNameLength + 1)]) {
    assert.equal(teamNameSchema.safeParse(name).success, false);
  }
});
