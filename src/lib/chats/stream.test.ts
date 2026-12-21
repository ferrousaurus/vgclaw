import assert from "node:assert/strict";
import { test } from "node:test";
import {
  convertMessagesToModelMessages,
  chatParamsFromRequestBody,
  modelMessagesToUIMessages,
  uiMessagesToWire,
  type StreamChunk,
  type UIMessage,
} from "@tanstack/ai";
import { persistChatStream } from "#vgclaw/lib/chats/stream.ts";
import { suggestionGroupSchema } from "#vgclaw/lib/teams/advisor-suggest.ts";

const userMessage: UIMessage = {
  id: "question",
  role: "user",
  parts: [{ type: "text", content: "Review this team" }],
};

async function* events(chunks: StreamChunk[]) {
  yield* chunks;
}

// These JSON wire fixtures use the AG-UI enum's serialized string values.
const reply = [
  { type: "RUN_STARTED", threadId: "chat", runId: "run" },
  { type: "TEXT_MESSAGE_START", messageId: "answer", role: "assistant" },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "answer", delta: "Try " },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "answer", delta: "Pikachu." },
  { type: "TEXT_MESSAGE_END", messageId: "answer" },
  { type: "RUN_FINISHED", threadId: "chat", runId: "run" },
] as StreamChunk[];

async function roundTripMessages(messages: UIMessage[]) {
  const parsed = await chatParamsFromRequestBody({
    threadId: "chat",
    runId: "run",
    messages: uiMessagesToWire(messages),
    tools: [],
    context: [],
  });
  return modelMessagesToUIMessages(convertMessagesToModelMessages(parsed.messages));
}

test("delivered text and completed replies are saved by the final flush and reloadable", async () => {
  let stored: UIMessage[] = [userMessage];
  const delivered: StreamChunk[] = [];
  // eslint-disable-next-line eslint/require-await -- persistChatStream save callback must return Promise<void>
  for await (const chunk of persistChatStream(events(reply), [userMessage], async (messages) => {
    stored = structuredClone(messages);
  })) {
    delivered.push(chunk);
    if (chunk.type === "RUN_FINISHED") {
      assert.equal(stored[1].id, "answer");
      assert.ok(JSON.stringify(stored).includes("Try Pikachu."));
    }
  }
  assert.deepEqual(delivered, reply);
  /* eslint-disable unicorn/prefer-structured-clone -- deliberately reloads through JSON to simulate persisted messages */
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone -- deliberately reloads through JSON to simulate persisted messages
  const reloaded = JSON.parse(JSON.stringify(stored));
  /* eslint-enable unicorn/prefer-structured-clone */
  const roundTrip = await roundTripMessages(reloaded);
  assert.deepEqual(
    roundTrip.map(({ id }) => id),
    ["question", "answer"],
  );
  assert.ok(JSON.stringify(roundTrip).includes("Try Pikachu."));
});

test("saves at most once per 500 ms window with a final flush before RUN_FINISHED", async () => {
  let time = 0;
  const writes: { at: number; stored: string }[] = [];
  let stored: UIMessage[] = [];
  const content = (delta: string): StreamChunk =>
    ({ type: "TEXT_MESSAGE_CONTENT", messageId: "answer", delta }) as StreamChunk;
  const timeline: { at: number; chunk: StreamChunk }[] = [
    { at: 0, chunk: { type: "RUN_STARTED", threadId: "chat", runId: "run" } as StreamChunk },
    {
      at: 0,
      chunk: { type: "TEXT_MESSAGE_START", messageId: "answer", role: "assistant" } as StreamChunk,
    },
    { at: 100, chunk: content("A") },
    { at: 200, chunk: content("B") },
    { at: 300, chunk: content("C") },
    { at: 400, chunk: content("D") },
    { at: 499, chunk: content("E") },
    { at: 500, chunk: content("F") },
    { at: 600, chunk: content("G") },
    { at: 700, chunk: { type: "TEXT_MESSAGE_END", messageId: "answer" } as StreamChunk },
    { at: 999, chunk: content("H") },
    { at: 1000, chunk: { type: "STEP_FINISHED", stepName: "step" } as StreamChunk },
    { at: 1100, chunk: content("J") },
    { at: 1200, chunk: { type: "RUN_FINISHED", threadId: "chat", runId: "run" } as StreamChunk },
  ];
  const timedStream = (async function* timedStream() {
    for (const { at, chunk } of timeline) {
      time = at;
      yield chunk;
    }
  })();

  let deliveredRunFinished = false;
  for await (const chunk of persistChatStream(
    timedStream,
    [userMessage],
    // eslint-disable-next-line eslint/require-await -- persistChatStream save callback must return Promise<void>
    async (messages) => {
      stored = structuredClone(messages);
      writes.push({ at: time, stored: JSON.stringify(messages) });
    },
    () => time,
  )) {
    if (chunk.type === "TEXT_MESSAGE_END") {
      // A boundary inside the window does not bypass it.
      assert.equal(writes.length, 2);
    }
    if (chunk.type === "STEP_FINISHED") {
      // A boundary flushes once the window has elapsed.
      assert.equal(writes.length, 3);
    }
    if (chunk.type === "RUN_FINISHED") {
      // The final flush completes before RUN_FINISHED is delivered.
      assert.deepEqual(
        writes.map(({ at }) => at),
        [0, 500, 1000, 1200],
      );
      assert.ok(writes.at(-1)?.stored.includes("ABCDEFGHJ"));
      deliveredRunFinished = true;
    }
  }

  assert.ok(deliveredRunFinished);
  assert.deepEqual(
    writes.map(({ at }) => at),
    [0, 500, 1000, 1200],
  );
  for (let index = 1; index < writes.length - 1; index += 1) {
    assert.ok(
      writes[index].at - writes[index - 1].at >= 500,
      "stream writes must respect the 500 ms window",
    );
  }
  // The final flush is guaranteed even when it falls inside the window.
  assert.ok(writes.at(-1)!.at - writes.at(-2)!.at < 500);
  assert.equal(writes.at(-1)!.stored, JSON.stringify(stored));
});

test("Stop preserves all text already delivered without needing a terminal event", async () => {
  let stored: UIMessage[] = [];
  // eslint-disable-next-line eslint/require-await -- persistChatStream save callback must return Promise<void>
  for await (const chunk of persistChatStream(events(reply), [userMessage], async (messages) => {
    stored = structuredClone(messages);
  })) {
    if (chunk.type === "TEXT_MESSAGE_CONTENT") {
      break;
    }
  }
  assert.ok(JSON.stringify(stored).includes("Try "));
  assert.ok(!JSON.stringify(stored).includes("Pikachu."));
});

test("tool calls and results survive storage and the request wire round-trip", async () => {
  const chunks = [
    reply[0],
    {
      type: "TOOL_CALL_START",
      toolCallId: "tool",
      toolCallName: "get_current_team",
      parentMessageId: "answer",
    },
    { type: "TOOL_CALL_ARGS", toolCallId: "tool", delta: "{}" },
    { type: "TOOL_CALL_END", toolCallId: "tool" },
    { type: "TOOL_CALL_RESULT", messageId: "result", toolCallId: "tool", content: '{"roster":[]}' },
    reply[5],
  ] as StreamChunk[];
  let stored: UIMessage[] = [];
  // eslint-disable-next-line eslint/require-await -- persistChatStream save callback must return Promise<void>
  for await (const _chunk of persistChatStream(events(chunks), [userMessage], async (messages) => {
    stored = structuredClone(messages);
  })) {
    /* Drain the stream. */
  }
  const reloaded = await roundTripMessages(stored);
  const assistant = reloaded.find(({ role }) => role === "assistant");
  assert.ok(assistant?.parts.some((part) => part.type === "tool-call" && part.id === "tool"));
  assert.ok(JSON.stringify(assistant).includes("roster"));
});

test("failed storage never delivers unsaved content as a successful reply", async () => {
  const delivered: StreamChunk[] = [];
  await assert.rejects(async () => {
    // eslint-disable-next-line eslint/require-await -- persistChatStream save callback must return Promise<void>; throw must reject
    for await (const chunk of persistChatStream(events(reply), [userMessage], async () => {
      throw new Error("Storage unavailable");
    })) {
      delivered.push(chunk);
    }
  }, /Storage unavailable/);
  assert.ok(
    !delivered.some(({ type }) => type === "TEXT_MESSAGE_CONTENT" || type === "RUN_FINISHED"),
  );
});

test("suggestion buttons are persisted before delivery and survive reload and wire conversion", async () => {
  const suggestion = suggestionGroupSchema.parse({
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
        changes: ["Add Feraligatr with four moves."],
        warnings: [],
      },
    ],
  });
  const chunks = [
    reply[0],
    {
      type: "TOOL_CALL_START",
      toolCallId: "suggestion",
      toolCallName: "suggest",
      parentMessageId: "answer",
    },
    { type: "TOOL_CALL_ARGS", toolCallId: "suggestion", delta: "{}" },
    { type: "TOOL_CALL_END", toolCallId: "suggestion" },
    {
      type: "TOOL_CALL_RESULT",
      messageId: "result",
      toolCallId: "suggestion",
      content: JSON.stringify(suggestion),
    },
    reply[5],
  ] as StreamChunk[];
  let stored: UIMessage[] = [];
  // eslint-disable-next-line eslint/require-await -- persistChatStream save callback must return Promise<void>
  for await (const chunk of persistChatStream(events(chunks), [userMessage], async (messages) => {
    stored = structuredClone(messages);
  })) {
    if (chunk.type === "RUN_FINISHED") {
      assert.ok(JSON.stringify(stored).includes("Add Feraligatr with this moveset"));
    }
  }
  /* eslint-disable unicorn/prefer-structured-clone -- deliberately reloads through JSON to simulate persisted messages */
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone -- deliberately reloads through JSON to simulate persisted messages
  const reloaded = await roundTripMessages(JSON.parse(JSON.stringify(stored)));
  /* eslint-enable unicorn/prefer-structured-clone */
  const call = reloaded
    .flatMap((message) => message.parts)
    .find((part) => part.type === "tool-call" && part.id === "suggestion");
  assert.equal(call?.type, "tool-call");
  if (call?.type !== "tool-call") {
    return;
  }
  assert.deepEqual(suggestionGroupSchema.parse(call.output), suggestion);
});
