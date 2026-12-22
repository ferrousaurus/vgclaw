import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { ChatSessionContext, type ChatSession } from "#vgclaw/components/chat/ChatSession.tsx";
import { renderToStaticMarkup } from "react-dom/server";

// Node's test runner does not load CSS modules; stub them so Chat can render.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { default: Chat } = await import("#vgclaw/components/chat/index.tsx");

function renderChat(isLoading: boolean): string {
  const session = {
    messages: [],
    sendMessage: () => null,
    isLoading,
    error: undefined,
    stop: () => null,
    threadId: "test-thread",
  } as unknown as ChatSession;

  return renderToStaticMarkup(
    <ChatSessionContext.Provider value={session}>
      <Chat />
    </ChatSessionContext.Provider>,
  );
}

function logElement(markup: string): string {
  const match = markup.match(/<div[^>]*role="log"[^>]*>/);
  assert.ok(match, "chat log element renders");
  return match[0];
}

function assertBaseLogSemantics(log: string): void {
  assert.match(log, /role="log"/);
  assert.match(log, /aria-live="polite"/);
  assert.match(log, /aria-relevant="additions text"/);
  assert.match(log, /aria-label="Chat messages"/);
  assert.match(log, /tabindex="0"/);
}

test("streaming chat log sets aria-busy and keeps base semantics", () => {
  const log = logElement(renderChat(true));
  assert.match(log, /aria-busy="true"/);
  assertBaseLogSemantics(log);
});

test("idle chat log omits aria-busy and keeps base semantics", () => {
  const log = logElement(renderChat(false));
  assert.doesNotMatch(log, /aria-busy/);
  assertBaseLogSemantics(log);
});
