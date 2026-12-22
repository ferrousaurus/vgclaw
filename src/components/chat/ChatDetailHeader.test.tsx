import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { ChatSession } from "#vgclaw/components/chat/ChatSession.tsx";
import { JSDOM } from "jsdom";

// The header's module graph imports CSS modules, which Node cannot load on its
// own. Stub them out for this suite only.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});

const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ChatDetailHeader } = await import("#vgclaw/components/chat/TeamChatsDetailView.tsx");
const { ChatSessionContext } = await import("#vgclaw/components/chat/ChatSession.tsx");

function renderHeader(options: { isLoading: boolean; stop: () => void; onBack: () => void }) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const session = {
    isLoading: options.isLoading,
    stop: options.stop,
    messages: [],
  } as unknown as ChatSession;
  act(() => {
    root.render(
      createElement(
        ChatSessionContext.Provider,
        { value: session },
        createElement(ChatDetailHeader, { title: "Test chat", onBack: options.onBack }),
      ),
    );
  });
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

test("Back renders enabled while streaming and the wait hint is gone", () => {
  const view = renderHeader({ isLoading: true, stop: () => {}, onBack: () => {} });
  try {
    const button = view.container.querySelector("button");
    assert.ok(button, "expected a Back button");
    assert.equal(button.disabled, false);
    const text = view.container.textContent ?? "";
    assert.ok(text.includes("Back"));
    assert.ok(!text.includes("Reply in progress"));
    assert.ok(!text.includes("wait or click Stop before going back"));
  } finally {
    view.unmount();
  }
});

test("clicking Back while streaming stops the run, then navigates back", () => {
  const calls: string[] = [];
  const view = renderHeader({
    isLoading: true,
    stop: () => calls.push("stop"),
    onBack: () => calls.push("onBack"),
  });
  try {
    const button = view.container.querySelector("button");
    assert.ok(button);
    act(() => {
      button.click();
    });
    assert.deepEqual(calls, ["stop", "onBack"]);
  } finally {
    view.unmount();
  }
});

test("clicking Back when idle navigates back without calling stop", () => {
  const calls: string[] = [];
  const view = renderHeader({
    isLoading: false,
    stop: () => calls.push("stop"),
    onBack: () => calls.push("onBack"),
  });
  try {
    const button = view.container.querySelector("button");
    assert.ok(button);
    act(() => {
      button.click();
    });
    assert.deepEqual(calls, ["onBack"]);
  } finally {
    view.unmount();
  }
});
