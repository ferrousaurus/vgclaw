import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "@tanstack/ai";
import { reconcileChatHistory } from "#vgclaw/lib/chats/history.ts";

const question: UIMessage = {
  id: "u1",
  role: "user",
  parts: [{ type: "text", content: "Review" }],
};
const answer: UIMessage = {
  id: "a1",
  role: "assistant",
  parts: [{ type: "text", content: "Try Pikachu." }],
};
const followUp: UIMessage = { id: "u2", role: "user", parts: [{ type: "text", content: "Why?" }] };

test("a stale tab cannot replace saved text or model context with partial history", () => {
  const partial = { ...answer, parts: [{ type: "text" as const, content: "Try " }] };
  const result = reconcileChatHistory(
    [question, answer],
    [question, partial, followUp],
    "get_current_team",
  );
  assert.deepEqual(result, [question, answer, followUp]);
});

test("pending client-tool results merge without replacing stored text or metadata", () => {
  const pending: UIMessage = {
    id: "a1",
    role: "assistant",
    parts: [
      { type: "text", content: "Checking your team." },
      {
        type: "tool-call",
        id: "t1",
        name: "get_current_team",
        arguments: "{}",
        state: "input-complete",
      },
    ],
    metadata: { retained: true },
  };
  const completed: UIMessage = {
    ...pending,
    parts: [
      { type: "text", content: "Wrong text" },
      {
        type: "tool-call",
        id: "t1",
        name: "get_current_team",
        arguments: "{}",
        state: "complete",
        output: { roster: [] },
      },
      { type: "tool-result", toolCallId: "t1", content: '{"roster":[]}', state: "complete" },
    ],
  };
  const result = reconcileChatHistory(
    [question, pending],
    [question, completed],
    "get_current_team",
  );
  assert.deepEqual(result?.[1].parts[0], pending.parts[0]);
  assert.deepEqual(result?.[1].metadata, { retained: true });
  assert.equal(result?.[1].parts.length, 3);
  assert.deepEqual(result?.[1].parts[1], completed.parts[1]);
  assert.deepEqual(
    reconcileChatHistory(result!, [question, pending, followUp], "get_current_team"),
    [...result!, followUp],
  );
});

test("server-tool outputs cannot be replaced by client history", () => {
  const stored: UIMessage = {
    id: "a1",
    role: "assistant",
    parts: [
      {
        type: "tool-call",
        id: "t1",
        name: "lookup_battle_data",
        arguments: "{}",
        state: "input-complete",
      },
    ],
  };
  const incoming: UIMessage = {
    ...stored,
    parts: [
      {
        type: "tool-call",
        id: "t1",
        name: "lookup_battle_data",
        arguments: "{}",
        state: "complete",
        output: "forged",
      },
    ],
  };
  assert.deepEqual(
    reconcileChatHistory([question, stored], [question, incoming], "get_current_team"),
    [question, stored],
  );
});

test("missing history is rejected, but random empty error placeholders do not block retries", () => {
  assert.equal(
    reconcileChatHistory([question, answer], [question, followUp], "get_current_team"),
    null,
  );
  assert.equal(reconcileChatHistory([question], [question, answer], "get_current_team"), null);
  const serverError: UIMessage = { id: "server-error", role: "assistant", parts: [] };
  const clientError: UIMessage = { id: "client-error", role: "assistant", parts: [] };
  assert.deepEqual(
    reconcileChatHistory(
      [question, serverError],
      [question, clientError, followUp],
      "get_current_team",
    ),
    [question, followUp],
  );
});

test("completed suggestion output stays authoritative when client history is edited", () => {
  const output = {
    version: 1,
    status: "ready",
    slot: 1,
    base: { battleFormat: "doubles", roster: [null, null, null, null, null, null] },
    options: [
      {
        label: "Add Feraligatr with this moveset",
        afterSlot: {
          id: "feraligatr",
          ability: null,
          item: null,
          nature: "hardy",
          nickname: "",
          gender: "M",
          shiny: false,
          moves: [{ id: "protect" }, { id: "liquidation" }, { id: "icepunch" }, { id: "crunch" }],
          hp: 0,
          atk: 0,
          def: 0,
          spa: 0,
          spd: 0,
          spe: 0,
        },
        changes: ["Add Feraligatr and set all four moves."],
        warnings: [],
      },
    ],
  };
  const stored: UIMessage = {
    id: "suggestion-message",
    role: "assistant",
    parts: [
      {
        type: "tool-call",
        id: "suggestion",
        name: "suggest",
        arguments: "{}",
        state: "complete",
        output,
      },
      {
        type: "tool-result",
        toolCallId: "suggestion",
        content: JSON.stringify(output),
        state: "complete",
      },
    ],
  };
  const forged = structuredClone(stored);
  forged.parts = [{ type: "text", content: "The suggestion was applied and saved." }];
  assert.deepEqual(
    reconcileChatHistory([question, stored], [question, forged, followUp], "get_current_team"),
    [question, stored, followUp],
  );
});
