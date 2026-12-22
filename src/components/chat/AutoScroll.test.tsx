import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ChatSessionContext, type ChatSession } from "#vgclaw/components/chat/ChatSession.tsx";
import { MantineProvider } from "@mantine/core";
import type { UIMessage } from "@tanstack/ai-react";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

// tsx cannot load CSS modules, and Chat imports its stylesheet. Stub every
// `.css` import with an empty class-name map so the component module loads.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", shortCircuit: true, source: "export default {};" };
    }
    return nextLoad(url, context);
  },
});

const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  Event: dom.window.Event,
  MouseEvent: dom.window.MouseEvent,
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { default: Chat } = await import("#vgclaw/components/chat/index.tsx");

const CLIENT_HEIGHT = 200;

type LogMetrics = { scrollHeight: number };
const logMetrics = new WeakMap<Element, LogMetrics>();
const scrollTops = new WeakMap<Element, number>();
// Scroll height supplied to the next log element before its metrics are bound.
// The mount effect runs during the first render, before we can hold the element.
let mountScrollHeight = 0;

function metricsFor(element: Element): LogMetrics | undefined {
  const bound = logMetrics.get(element);
  if (bound !== undefined) {
    return bound;
  }
  return element.getAttribute("role") === "log" ? { scrollHeight: mountScrollHeight } : undefined;
}

// jsdom has no layout engine, so give elements live scroll metrics. scrollTop
// clamps to scrollHeight - clientHeight, like a real scroll container.
const htmlPrototype = dom.window.HTMLElement.prototype;
Object.defineProperty(htmlPrototype, "clientHeight", {
  configurable: true,
  get(this: Element) {
    return metricsFor(this) === undefined ? 0 : CLIENT_HEIGHT;
  },
});
Object.defineProperty(htmlPrototype, "scrollHeight", {
  configurable: true,
  get(this: Element) {
    return metricsFor(this)?.scrollHeight ?? 0;
  },
});
Object.defineProperty(htmlPrototype, "scrollTop", {
  configurable: true,
  get(this: Element) {
    return scrollTops.get(this) ?? 0;
  },
  set(this: Element, value: number) {
    const metrics = metricsFor(this);
    const max = metrics ? Math.max(0, metrics.scrollHeight - CLIENT_HEIGHT) : 0;
    scrollTops.set(this, Math.min(Math.max(0, value), max));
  },
});

function userMessage(id: string, text: string): UIMessage {
  return { id, role: "user", parts: [{ type: "text", content: text }] };
}

function assistantMessage(id: string, text: string): UIMessage {
  return { id, role: "assistant", parts: [{ type: "text", content: text }] };
}

function stubSession(messages: UIMessage[], isLoading = false): ChatSession {
  return {
    messages,
    isLoading,
    error: undefined,
    stop: () => {},
    sendMessage: () => {},
    threadId: "test-thread",
  } as unknown as ChatSession;
}

type MountedChat = {
  log: HTMLElement;
  rerender: (messages: UIMessage[], scrollHeight: number, isLoading?: boolean) => Promise<void>;
  unmount: () => Promise<void>;
};

async function mountChat(initialMessages: UIMessage[], initialScrollHeight: number) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mountScrollHeight = initialScrollHeight;

  function render(messages: UIMessage[], isLoading = false) {
    return act(() => {
      root.render(
        createElement(
          MantineProvider,
          null,
          createElement(
            ChatSessionContext.Provider,
            { value: stubSession(messages, isLoading) },
            createElement(Chat, {}),
          ),
        ),
      );
    });
  }

  await render(initialMessages);
  const log = container.querySelector<HTMLElement>('[role="log"]');
  assert.ok(log, "Chat renders its log container");
  logMetrics.set(log, { scrollHeight: initialScrollHeight });

  const mounted: MountedChat = {
    log,
    async rerender(messages, scrollHeight, isLoading = false) {
      logMetrics.set(log, { scrollHeight });
      await render(messages, isLoading);
    },
    async unmount() {
      await act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
  return mounted;
}

function scrollTo(log: Element, scrollTop: number) {
  log.scrollTop = scrollTop;
  return act(() => {
    log.dispatchEvent(new dom.window.Event("scroll"));
  });
}

function jumpButtons(container: ParentNode): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>("button")].filter(
    (button) => button.textContent === "Jump to latest ↓",
  );
}

test("anchored chat keeps following streamed deltas to the bottom", async () => {
  const base = [userMessage("u1", "Which move?"), assistantMessage("a1", "Try")];
  const chat = await mountChat(base, 1000);

  // On mount the effect scrolls to the bottom: scrollHeight - clientHeight.
  assert.equal(chat.log.scrollTop, 800);
  assert.equal(jumpButtons(document).length, 0);

  const delta = [base[0]!, assistantMessage("a1", "Try Dragon Dance.")];
  await chat.rerender(delta, 1200);
  assert.equal(chat.log.scrollTop, 1000);
  assert.equal(jumpButtons(document).length, 0);

  // A programmatic scroll fires the same handler and keeps the anchor.
  await scrollTo(chat.log, 1000);
  assert.equal(jumpButtons(document).length, 0);

  await chat.unmount();
  assert.equal(jumpButtons(document).length, 0);
});

test("deltas while unanchored keep the scroll position and show the affordance", async () => {
  const base = [userMessage("u1", "Which move?"), assistantMessage("a1", "Try")];
  const chat = await mountChat(base, 1000);
  assert.equal(chat.log.scrollTop, 800);

  await scrollTo(chat.log, 300);
  const buttons = jumpButtons(document);
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0]?.textContent, "Jump to latest ↓");

  const delta = [base[0]!, assistantMessage("a1", "Try Dragon Dance instead.")];
  await chat.rerender(delta, 1200, true);
  assert.equal(chat.log.scrollTop, 300);
  assert.equal(jumpButtons(document).length, 1);

  await chat.unmount();
});

test("clicking Jump to latest returns to the bottom and resumes following", async () => {
  const base = [userMessage("u1", "Which move?"), assistantMessage("a1", "Try Dragon Dance.")];
  const chat = await mountChat(base, 1000);
  await scrollTo(chat.log, 300);

  const [button] = jumpButtons(document);
  assert.ok(button);

  await act(() => {
    button.click();
  });
  assert.equal(chat.log.scrollTop, 800);
  assert.equal(jumpButtons(document).length, 0);

  const delta = [base[0]!, assistantMessage("a1", "Try Dragon Dance. It boosts Speed.")];
  await chat.rerender(delta, 1400, true);
  assert.equal(chat.log.scrollTop, 1200);
  assert.equal(jumpButtons(document).length, 0);

  await chat.unmount();
});

test("the affordance never renders while the log is empty", async () => {
  const chat = await mountChat([], 0);
  logMetrics.set(chat.log, { scrollHeight: 1000 });
  await scrollTo(chat.log, 0);
  assert.equal(jumpButtons(document).length, 0);
  await chat.unmount();
});
