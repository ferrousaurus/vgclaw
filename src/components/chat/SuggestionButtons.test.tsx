import assert from "node:assert/strict";
import { test } from "node:test";
import SuggestionButtons, {
  type SuggestionButtonClasses,
} from "#vgclaw/components/chat/SuggestionButtons.tsx";
import {
  buildAskAgainPrompt,
  extractMessageDisplayItems,
  parseSuggestionOutput,
} from "#vgclaw/components/chat/suggestion-button-values.ts";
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
const appliedSlot = makeSlot("feraligatr", ["protect", "liquidation", "icepunch", "dragondance"]);
const altSlot = makeSlot("feraligatr", ["protect", "liquidation", "doubleedge", "dragondance"]);

const baseAdvisor: AdvisorContext = {
  battleFormat: "doubles",
  roster: makeRoster(baseSlot),
};

const sampleGroup: SuggestionGroup = {
  version: 2,
  status: "ready",
  slot: 1,
  base: baseAdvisor,
  options: [
    {
      label: "Replace Feraligatr's Crunch with Dragon Dance.",
      effects: [{ field: "moves[4]", before: { id: "crunch" }, after: { id: "dragondance" } }],
      slotReset: false,
      afterSlot: appliedSlot,
      changes: ["Move 4: Crunch → Dragon Dance"],
      warnings: [],
    },
    {
      label: "Replace Feraligatr's Ice Punch and Crunch.",
      effects: [
        { field: "moves[3]", before: { id: "icepunch" }, after: { id: "doubleedge" } },
        { field: "moves[4]", before: { id: "crunch" }, after: { id: "dragondance" } },
      ],
      slotReset: false,
      afterSlot: altSlot,
      changes: ["Move 3: Ice Punch → Double-Edge", "Move 4: Crunch → Dragon Dance"],
      warnings: ["Replaces Ice coverage with setup"],
    },
  ],
};

const legacyGroup: SuggestionGroup = {
  version: 1,
  status: "ready",
  slot: 1,
  base: baseAdvisor,
  options: [
    {
      label: "Set Feraligatr's moveset to Protect / Liquidation / Double-Edge / Dragon Dance",
      afterSlot: altSlot,
      changes: ["Move 3: Ice Punch → Double-Edge", "Move 4: Crunch → Dragon Dance"],
      warnings: [],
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
  suggestionAskAgain: "suggestionAskAgain",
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

function renderButtons(
  group: SuggestionGroup,
  overrides: {
    teamAdvisor?: AdvisorContext;
    teamSuggestions?: TeamSuggestionControls;
    disabled?: boolean;
    lastApplied?: { toolCallId: string; optionIndex: number; slot: number; label: string };
    onAskAgain?: (prompt: string) => void;
  } = {},
): string {
  return renderToStaticMarkup(
    createElement(SuggestionButtons, {
      toolCallId: "suggest-1",
      group,
      classes: testClasses,
      ...(overrides.teamAdvisor === undefined ? {} : { teamAdvisor: overrides.teamAdvisor }),
      ...(overrides.teamSuggestions === undefined
        ? {}
        : { teamSuggestions: overrides.teamSuggestions }),
      ...(overrides.disabled === undefined ? {} : { disabled: overrides.disabled }),
      ...(overrides.lastApplied === undefined ? {} : { lastApplied: overrides.lastApplied }),
      ...(overrides.onAskAgain === undefined ? {} : { onAskAgain: overrides.onAskAgain }),
      onAttemptApply: () => {},
    }),
  );
}

test("parseSuggestionOutput validates ready, rejected, and malformed/unknown payloads", () => {
  const ready = parseSuggestionOutput(JSON.stringify(sampleGroup));
  assert.equal(ready.kind, "ready");
  if (ready.kind === "ready") {
    assert.equal(ready.group.version, 2);
  }

  const legacyReady = parseSuggestionOutput(JSON.stringify(legacyGroup));
  assert.equal(legacyReady.kind, "ready");
  if (legacyReady.kind === "ready") {
    assert.equal(legacyReady.group.version, 1);
  }

  const rejected = parseSuggestionOutput({
    version: 1,
    status: "rejected",
    message: "Cannot suggest an illegal move.",
  });
  assert.deepEqual(rejected, {
    kind: "rejected",
    message: "Cannot suggest an illegal move.",
  });

  const unknownVersion = parseSuggestionOutput({ ...sampleGroup, version: 3 });
  assert.equal(unknownVersion.kind, "malformed");

  const missingEffects = parseSuggestionOutput({
    ...sampleGroup,
    options: [{ ...sampleGroup.options[0]!, effects: undefined }],
  });
  assert.equal(missingEffects.kind, "malformed");

  const badJson = parseSuggestionOutput("{not-valid-json");
  assert.equal(badJson.kind, "malformed");
});

test("extractMessageDisplayItems renders message text before suggestion buttons", () => {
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

test("extractMessageDisplayItems keeps buttons after the text even when the tool call came first", () => {
  const parts: UIMessage["parts"] = [
    {
      type: "tool-call",
      id: "suggest-1",
      name: suggestToolName,
      arguments: "{}",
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
    { type: "text", content: "I suggest replacing Crunch" },
    { type: "text", content: "with Dragon Dance for setup." },
  ];

  const items = extractMessageDisplayItems(parts);
  assert.deepEqual(
    items.map((item) => item.kind),
    ["text", "suggest-output"],
  );
  if (items[0]?.kind === "text") {
    assert.deepEqual(items[0].parts, [
      "I suggest replacing Crunch",
      "with Dragon Dance for setup.",
    ]);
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

test("SuggestionButtons renders actionable buttons with labels, changes, and warnings", () => {
  const html = renderButtons(sampleGroup, {
    teamAdvisor: baseAdvisor,
    teamSuggestions: noopControls,
  });

  assert.match(html, /role="group"/);
  assert.match(html, /Suggested changes for Slot 1/);
  assert.match(html, /Crunch with Dragon Dance\./);
  assert.match(html, /Move 3: Ice Punch → Double-Edge/);
  assert.match(html, /Warning: Replaces Ice coverage with setup/);
  assert.doesNotMatch(html, /disabled/);
  assert.doesNotMatch(html, /Already matches team/);
});

test("SuggestionButtons marks applied options and finishes partially applied siblings", () => {
  const appliedAdvisor: AdvisorContext = {
    battleFormat: "doubles",
    roster: makeRoster(appliedSlot),
  };
  const justAppliedHtml = renderButtons(sampleGroup, {
    teamAdvisor: appliedAdvisor,
    teamSuggestions: noopControls,
    lastApplied: {
      toolCallId: "suggest-1",
      optionIndex: 0,
      slot: 1,
      label: sampleGroup.options[0]!.label,
    },
  });
  assert.match(justAppliedHtml, /Applied in editor/);

  const appliedHtml = renderButtons(sampleGroup, {
    teamAdvisor: appliedAdvisor,
    teamSuggestions: noopControls,
  });
  assert.match(appliedHtml, /Already matches team/);
  // Option 2 stays actionable: its Move 3 change is still pending.
  assert.match(appliedHtml, /Ice Punch and Crunch\./);
});

test("SuggestionButtons disables invalid options with the specific reason", () => {
  const formatChanged: AdvisorContext = {
    battleFormat: "singles",
    roster: makeRoster(baseSlot),
  };
  assert.match(
    renderButtons(sampleGroup, { teamAdvisor: formatChanged, teamSuggestions: noopControls }),
    /The battle format changed since this suggestion\./,
  );

  const crunchReplaced = makeSlot("feraligatr", ["protect", "liquidation", "icepunch", "taunt"]);
  const crunchGoneHtml = renderButtons(sampleGroup, {
    teamAdvisor: { battleFormat: "doubles", roster: makeRoster(crunchReplaced) },
    teamSuggestions: noopControls,
  });
  assert.match(crunchGoneHtml, /No longer has Crunch in Move 4\./);
  assert.match(crunchGoneHtml, /disabled/);

  const alreadyKnown = makeSlot("feraligatr", ["protect", "liquidation", "dragondance", "crunch"]);
  const duplicateHtml = renderButtons(sampleGroup, {
    teamAdvisor: { battleFormat: "doubles", roster: makeRoster(alreadyKnown) },
    teamSuggestions: noopControls,
  });
  assert.match(duplicateHtml, /Dragondance is already known\./);

  const pokemonGone = makeRoster(
    makeSlot("moltres", ["protect", "liquidation", "icepunch", "crunch"]),
  );
  const goneHtml = renderButtons(sampleGroup, {
    teamAdvisor: { battleFormat: "doubles", roster: pokemonGone },
    teamSuggestions: noopControls,
  });
  assert.match(goneHtml, /Feraligatr is no longer in Slot 1\./);
});

test("buildAskAgainPrompt formats the re-request prompt for the option and slot", () => {
  assert.equal(
    buildAskAgainPrompt(sampleGroup, 0),
    "Re-suggest Replace Feraligatr's Crunch with Dragon Dance. for slot 1",
  );
  assert.equal(
    buildAskAgainPrompt({ ...sampleGroup, slot: 3 }, 1),
    "Re-suggest Replace Feraligatr's Ice Punch and Crunch. for slot 3",
  );
});

test("SuggestionButtons renders Ask again on stale options only", () => {
  const crunchReplaced: AdvisorContext = {
    battleFormat: "doubles",
    roster: makeRoster(makeSlot("feraligatr", ["protect", "liquidation", "icepunch", "taunt"])),
  };
  const asked: string[] = [];
  const recordAskAgain = (prompt: string) => {
    asked.push(prompt);
  };

  const staleHtml = renderButtons(sampleGroup, {
    teamAdvisor: crunchReplaced,
    teamSuggestions: noopControls,
    onAskAgain: recordAskAgain,
  }).replaceAll("&#x27;", "'");
  assert.match(staleHtml, /No longer has Crunch in Move 4\./);
  assert.match(staleHtml, />Ask again</);
  assert.match(
    staleHtml,
    /aria-label="Ask again: re-suggest Replace Feraligatr's Crunch with Dragon Dance\. for Slot 1"/,
  );
  assert.equal(asked.length, 0);

  // The action ignores the disabled prop while the option button stays disabled.
  const staleDisabledHtml = renderButtons(sampleGroup, {
    teamAdvisor: crunchReplaced,
    teamSuggestions: noopControls,
    disabled: true,
    onAskAgain: recordAskAgain,
  });
  assert.match(staleDisabledHtml, />Ask again</);
  assert.equal(asked.length, 0);

  const readyHtml = renderButtons(sampleGroup, {
    teamAdvisor: baseAdvisor,
    teamSuggestions: noopControls,
    onAskAgain: recordAskAgain,
  });
  assert.doesNotMatch(readyHtml, /Ask again/);

  const alreadyHtml = renderButtons(sampleGroup, {
    teamAdvisor: { battleFormat: "doubles", roster: makeRoster(appliedSlot) },
    teamSuggestions: noopControls,
    onAskAgain: recordAskAgain,
  });
  assert.match(alreadyHtml, /Already matches team/);
  assert.doesNotMatch(alreadyHtml, /Ask again/);

  const readOnlyHtml = renderButtons(sampleGroup, {
    teamAdvisor: baseAdvisor,
    onAskAgain: recordAskAgain,
  });
  assert.match(readOnlyHtml, /Unavailable \(read-only\)/);
  assert.doesNotMatch(readOnlyHtml, /Ask again/);

  const legacyHtml = renderButtons(legacyGroup, {
    teamAdvisor: baseAdvisor,
    teamSuggestions: noopControls,
    onAskAgain: recordAskAgain,
  });
  assert.doesNotMatch(legacyHtml, /Ask again/);
  assert.equal(asked.length, 0);
});

test("SuggestionButtons renders read-only and legacy suggestions as disabled", () => {
  const readOnlyHtml = renderButtons(sampleGroup, { teamAdvisor: baseAdvisor });
  assert.match(readOnlyHtml, /Unavailable \(read-only\)/);
  assert.match(readOnlyHtml, /disabled/);

  const legacyHtml = renderButtons(legacyGroup, {
    teamAdvisor: baseAdvisor,
    teamSuggestions: noopControls,
  });
  assert.match(legacyHtml, /This suggestion uses an older format and can no longer be applied\./);
  assert.match(legacyHtml, /disabled/);
  assert.doesNotMatch(legacyHtml, /Already matches team/);
});
