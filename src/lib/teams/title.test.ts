import assert from "node:assert/strict";
import { test } from "node:test";
import { getTeamEditorTitle } from "#vgclaw/lib/teams/title.ts";

test("an ok team with a name shows the team name", () => {
  assert.equal(getTeamEditorTitle({ status: "ok", team: { name: "Reds" } }), "Reds · VGClaw");
});

test("undefined loader data uses the fallback title", () => {
  assert.equal(getTeamEditorTitle(), "Team · VGClaw");
});

test("a forbidden result uses the fallback title", () => {
  assert.equal(getTeamEditorTitle({ status: "forbidden" }), "Team · VGClaw");
});

test("an invalid roster result uses the fallback title", () => {
  const result = { status: "invalid_roster", message: "Roster could not be read." };

  assert.equal(getTeamEditorTitle(result), "Team · VGClaw");
});

test("an ok team with an empty name uses the fallback title", () => {
  assert.equal(getTeamEditorTitle({ status: "ok", team: { name: "" } }), "Team · VGClaw");
});
