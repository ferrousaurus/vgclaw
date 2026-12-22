import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { JSDOM } from "jsdom";

// The modal's module graph imports CSS modules, which Node cannot load on its
// own. Stub them out for this suite only.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

// pretendToBeVisual supplies requestAnimationFrame/cancelAnimationFrame, which
// Mantine's Transition needs when a modal unmounts.
const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});

const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { MantineProvider } = await import("@mantine/core");
const { default: DeleteChatModal } = await import("#vgclaw/components/chat/DeleteChatModal.tsx");

type RenderedModal = {
  unmount: () => void;
};

function renderModal(options: {
  opened: boolean;
  chatToDelete: { id: string; title: string } | null;
  isDeleting?: boolean;
  deleteError?: string | null;
  onConfirmDelete?: () => void;
  onClose?: () => void;
}): RenderedModal {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  act(() => {
    root.render(
      createElement(
        MantineProvider,
        null,
        createElement(DeleteChatModal, {
          opened: options.opened,
          chatToDelete: options.chatToDelete,
          isDeleting: options.isDeleting ?? false,
          deleteError: options.deleteError ?? null,
          onClose: options.onClose ?? (() => {}),
          onConfirmDelete: options.onConfirmDelete ?? (() => {}),
        }),
      ),
    );
  });

  return {
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function bodyText(): string {
  return document.body.textContent ?? "";
}

function findButtonByText(text: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll("button")].find((button) =>
    (button.textContent ?? "").includes(text),
  );
}

test("an open modal names the chat, warns, and confirms on demand", () => {
  let confirmCalls = 0;
  let closeCalls = 0;
  const view = renderModal({
    opened: true,
    chatToDelete: { id: "9c8b7a65-4321-4def-aabb-ccddeeff0011", title: "Rain team review" },
    onConfirmDelete: () => {
      confirmCalls += 1;
    },
    onClose: () => {
      closeCalls += 1;
    },
  });

  try {
    const text = bodyText();
    assert.ok(text.includes("DELETE CHAT"), "modal has a title");
    assert.ok(text.includes("Rain team review"), "modal names the target chat");
    assert.ok(text.includes("#9c8b7a65"), "modal shows a short id tag");
    assert.ok(
      text.includes("permanently deletes the chat and its saved transcript"),
      "modal warns that deletion is permanent",
    );
    assert.ok(!text.includes("Unable to delete chat"), "no error shown while healthy");

    const confirm = findButtonByText("Delete chat");
    assert.ok(confirm, "expected a Delete chat button");
    const cancel = findButtonByText("Cancel");
    assert.ok(cancel, "expected a Cancel button");

    act(() => {
      cancel.click();
    });
    assert.equal(closeCalls, 1);

    act(() => {
      confirm!.click();
    });
    assert.equal(confirmCalls, 1);
  } finally {
    view.unmount();
  }
});

test("a delete failure is announced inside the modal", () => {
  const view = renderModal({
    opened: true,
    chatToDelete: { id: "9c8b7a65-4321-4def-aabb-ccddeeff0011", title: "Rain team review" },
    deleteError: "Could not delete that chat. It may have already been removed.",
  });

  try {
    const text = bodyText();
    assert.ok(text.includes("Unable to delete chat"), "error alert has a title");
    assert.ok(text.includes("Could not delete that chat"));
  } finally {
    view.unmount();
  }
});

test("a closed modal renders no content", () => {
  const view = renderModal({ opened: false, chatToDelete: null });

  try {
    assert.equal(bodyText().includes("DELETE CHAT"), false);
    assert.equal(findButtonByText("Delete chat"), undefined);
  } finally {
    view.unmount();
  }
});
