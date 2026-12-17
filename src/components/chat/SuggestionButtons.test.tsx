import assert from "node:assert/strict";
import { test } from "node:test";
import SuggestionButtons, {
  extractMessageDisplayItems,
  parseSuggestionOutput,
  type SuggestionButtonClasses,
} from "#vgclaw/components/chat/SuggestionButtons.tsx";
import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import {
  suggestToolName,
  type SuggestionGroup,
  type TeamSuggestionControls,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import type { UIMessage } from "@tanstack/ai-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

function makeSlot(id: string, moves: [string, string, string, string]): NonNullable<RosterSlot> {
  return {
    id,
    ability: { id: "sheerforce" },
    moves: [{ id: moves[0] }, { id: moves[1] }, { id: moves[2] }, { id: moves[3] }],
    item: { id: "lifeorb" },
    nature: "adamant",
    nickname: "",
    gender: "M",
    shiny: false,
    hp: 4,
    atk: 32,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 30,
  };
}

function makeRoster(slot0: RosterSlot): Roster {
  return [slot0, null, null, null, null, null];
}

const baseSlot = makeSlot("feraligatr", ["protect", "liquidation", "icepunch", "crunch"]);
const altSlot = makeSlot("feraligatr", ["protect", "liquidation", "doubleedge", "dragondance"]);

const baseAdvisor: AdvisorContext = {
  battleFormat: "doubles",
  roster: makeRoster(baseSlot),
};

const sampleGroup: SuggestionGroup = {
  version: 1,
  status: "ready",
  slot: 1,
  base: baseAdvisor,
  options: [
    {
      label: "Set Feraligatr's moveset to Protect / Liquidation / Ice Punch / Crunch",
      afterSlot: baseSlot,
      changes: ["Keep current Sheer Force moveset"],
      warnings: [],
    },
    {
      label: "Set Feraligatr's moveset to Protect / Liquidation / Double-Edge / Dragon Dance",
      afterSlot: altSlot,
      changes: ["Move 3: Ice Punch → Double-Edge", "Move 4: Crunch → Dragon Dance"],
      warnings: ["Replaces Ice coverage with setup"],
    },
  ],
};

const testClasses: SuggestionButtonClasses = {
  srOnly: "srOnly",
  suggestionGroup: "suggestionGroup",
  suggestionButton: "suggestionButton",
  suggestionButtonApplied: "suggestionButtonApplied",
  suggestionButtonStale: "suggestionButtonStale",
  suggestionButtonUnavailable: "suggestionButtonUnavailable",
  suggestionCursor: "suggestionCursor",
  suggestionContent: "suggestionContent",
  suggestionHeaderRow: "suggestionHeaderRow",
  suggestionSlotTag: "suggestionSlotTag",
  suggestionStateTag: "suggestionStateTag",
  suggestionLabel: "suggestionLabel",
  suggestionChanges: "suggestionChanges",
  suggestionChangeItem: "suggestionChangeItem",
  suggestionWarnings: "suggestionWarnings",
  suggestionWarningItem: "suggestionWarningItem",
};

const noopControls: TeamSuggestionControls = {
  onApply: () => {},
  saveStatus: "idle",
  saveError: null,
  onRetrySave: () => {},
};

test("parseSuggestionOutput validates ready, rejected, and malformed/unknown payloads", () => {
  const ready = parseSuggestionOutput(JSON.stringify(sampleGroup));
  assert.equal(ready.kind, "ready");

  const rejected = parseSuggestionOutput({
    version: 1,
    status: "rejected",
    message: "Cannot suggest an illegal move.",
  });
  assert.deepEqual(rejected, {
    kind: "rejected",
    message: "Cannot suggest an illegal move.",
  });

  const unknownVersion = parseSuggestionOutput({ ...sampleGroup, version: 2 });
  assert.equal(unknownVersion.kind, "malformed");

  const badJson = parseSuggestionOutput("{not-valid-json");
  assert.equal(badJson.kind, "malformed");
});

test("extractMessageDisplayItems deduplicates call output + result and preserves part order", () => {
  const parts: UIMessage["parts"] = [
    {
      type: "tool-call",
      id: "other-1",
      name: "get_current_team",
      arguments: "{}",
      state: "complete",
      output: {},
    },
    { type: "text", content: "Here are two options:" },
    {
      type: "tool-call",
      id: "suggest-1",
      name: suggestToolName,
      arguments: '{"raw":"hidden"}',
      state: "complete",
      output: sampleGroup,
    },
    {
      type: "tool-result",
      toolCallId: "suggest-1",
      name: suggestToolName,
      content: JSON.stringify(sampleGroup),
      state: "complete",
    },
  ];

  const items = extractMessageDisplayItems(parts);
  assert.equal(items.length, 2);
  assert.equal(items[0]?.kind, "text");
  assert.equal(items[1]?.kind, "suggest-output");
  if (items[1]?.kind === "suggest-output") {
    assert.equal(items[1].toolCallId, "suggest-1");
    assert.equal(items[1].parsed.kind, "ready");
  }
});

test("extractMessageDisplayItems supports tool-only messages and pending/error states", () => {
  const parts: UIMessage["parts"] = [
    {
      type: "tool-call",
      id: "suggest-pending",
      name: suggestToolName,
      arguments: '{"partial":',
      state: "input-streaming",
    },
    {
      type: "tool-call",
      id: "suggest-err",
      name: suggestToolName,
      arguments: "{}",
      state: "error",
    },
  ];

  const items = extractMessageDisplayItems(parts);
  assert.deepEqual(
    items.map((item) => item.kind),
    ["suggest-pending", "suggest-error"],
  );
});

test("extractMessageDisplayItems handles tool-result-only rejected and streaming parts", () => {
  const parts: UIMessage["parts"] = [
    {
      type: "tool-result",
      toolCallId: "suggest-streaming",
      name: suggestToolName,
      content: "",
      state: "streaming",
    },
    {
      type: "tool-result",
      toolCallId: "suggest-rejected",
      name: suggestToolName,
      content: JSON.stringify({
        version: 1,
        status: "rejected",
        message: "Cannot suggest an illegal move.",
      }),
      state: "complete",
    },
  ];

  const items = extractMessageDisplayItems(parts);
  assert.equal(items.length, 2);
  assert.equal(items[0]?.kind, "suggest-pending");
  assert.equal(items[1]?.kind, "suggest-output");
  if (items[1]?.kind === "suggest-output") {
    assert.deepEqual(items[1].parsed, {
      kind: "rejected",
      message: "Cannot suggest an illegal move.",
    });
  }
});

test("SuggestionButtons renders live states, changes, warnings, and stale copy", () => {
  const html = renderToStaticMarkup(
    createElement(SuggestionButtons, {
      toolCallId: "suggest-1",
      group: sampleGroup,
      classes: testClasses,
      teamAdvisor: baseAdvisor,
      teamSuggestions: noopControls,
      onAttemptApply: () => {},
    }),
  );

  assert.match(html, /role="group"/);
  assert.match(html, /Already matches team/);
  assert.match(html, /Move 3: Ice Punch → Double-Edge/);
  assert.match(html, /Warning: Replaces Ice coverage with setup/);

  const justAppliedHtml = renderToStaticMarkup(
    createElement(SuggestionButtons, {
      toolCallId: "suggest-1",
      group: sampleGroup,
      classes: testClasses,
      teamAdvisor: baseAdvisor,
      teamSuggestions: noopControls,
      lastApplied: {
        toolCallId: "suggest-1",
        optionIndex: 0,
        slot: 1,
        label: sampleGroup.options[0]!.label,
      },
      onAttemptApply: () => {},
    }),
  );
  assert.match(justAppliedHtml, /Applied in editor/);

  const staleAdvisor: AdvisorContext = {
    battleFormat: "singles",
    roster: makeRoster(baseSlot),
  };
  const staleHtml = renderToStaticMarkup(
    createElement(SuggestionButtons, {
      toolCallId: "suggest-1",
      group: sampleGroup,
      classes: testClasses,
      teamAdvisor: staleAdvisor,
      teamSuggestions: noopControls,
      onAttemptApply: () => {},
    }),
  );
  assert.match(staleHtml, /Team changed since this suggestion\./);

  const readOnlyHtml = renderToStaticMarkup(
    createElement(SuggestionButtons, {
      toolCallId: "suggest-1",
      group: sampleGroup,
      classes: testClasses,
      teamAdvisor: baseAdvisor,
      onAttemptApply: () => {},
    }),
  );
  assert.match(readOnlyHtml, /Unavailable \(read-only\)/);
});
