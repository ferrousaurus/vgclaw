import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "@tanstack/ai";
import { chatModelOf, stampChatModelMessages } from "#vgclaw/lib/chats/attribution.ts";
import { reconcileChatHistory } from "#vgclaw/lib/chats/history.ts";

const model = "openai/gpt-6-astra";

function textMessage(id: string, role: "user" | "assistant", content: string): UIMessage {
  return { id, role, parts: [{ type: "text", content }] };
}

test("stamps only the assistant messages this run created", () => {
  const userMessage = textMessage("user-1", "user", "build me a team");
  const historyAssistant = textMessage("assistant-1", "assistant", "sure");
  const newAssistant = textMessage("assistant-2", "assistant", "done");

  const stamped = stampChatModelMessages(
    [userMessage, historyAssistant, newAssistant],
    new Set(["user-1", "assistant-1"]),
    model,
  );

  assert.strictEqual(stamped[0], userMessage);
  assert.strictEqual(stamped[1], historyAssistant);
  assert.equal(chatModelOf(stamped[2]), model);
  assert.equal(chatModelOf(newAssistant), undefined);
});

test("never restamps a historical or already-stamped message", () => {
  const stampedEarlier: UIMessage = {
    ...textMessage("assistant-1", "assistant", "sure"),
    metadata: { model: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  };

  const stamped = stampChatModelMessages([stampedEarlier], new Set(["assistant-1"]), model);
  assert.strictEqual(stamped[0], stampedEarlier);
  assert.equal(chatModelOf(stampedEarlier), "nvidia/nemotron-3-ultra-550b-a55b:free");

  const alreadyStamped: UIMessage = {
    ...textMessage("assistant-2", "assistant", "new but stamped"),
    metadata: { model: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  };
  const stampedNew = stampChatModelMessages([alreadyStamped], new Set(), model);
  assert.strictEqual(stampedNew[0], alreadyStamped);
});

test("leaves user messages and other metadata keys untouched", () => {
  const newUser: UIMessage = {
    ...textMessage("user-2", "user", "thanks"),
    metadata: { draft: true },
  };

  const stamped = stampChatModelMessages([newUser], new Set(), model);
  assert.strictEqual(stamped[0], newUser);
  assert.equal(chatModelOf(newUser), undefined);

  const newAssistant: UIMessage = {
    ...textMessage("assistant-3", "assistant", "here you go"),
    metadata: { attempts: 2 },
  };
  const stampedAssistant = stampChatModelMessages([newAssistant], new Set(), model);
  assert.equal(chatModelOf(stampedAssistant[0]), model);
  assert.equal(stampedAssistant[0].metadata?.attempts, 2);
});

test("an attribution stamp survives history reconciliation", () => {
  const stored: UIMessage[] = [
    textMessage("user-1", "user", "build me a team"),
    {
      ...textMessage("assistant-1", "assistant", "here you go"),
      metadata: { model },
    },
  ];
  const incoming: UIMessage[] = [
    textMessage("user-1", "user", "build me a team"),
    textMessage("assistant-1", "assistant", "here you go"),
  ];

  const reconciled = reconcileChatHistory(stored, incoming, "getCurrentTeamTool");
  assert.ok(reconciled, "reconciliation must not reject an identical history");

  const assistantMessage = reconciled.find((message) => message.id === "assistant-1");
  assert.ok(assistantMessage, "the stored assistant message must survive");
  assert.equal(chatModelOf(assistantMessage), model);
});
