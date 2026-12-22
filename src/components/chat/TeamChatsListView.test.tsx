import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { JSDOM } from "jsdom";

// The list view's module graph imports CSS modules, which Node cannot load on
// its own. Stub them out for this suite only.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

// pretendToBeVisual supplies requestAnimationFrame/cancelAnimationFrame, which
// Mantine's Transition needs when the closed modal inside the view unmounts.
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
const { default: TeamChatsListView } =
  await import("#vgclaw/components/chat/TeamChatsListView.tsx");

type RenderedList = {
  container: HTMLElement;
  deleteTargets: { id: string; title: string }[];
  openedChatIds: string[];
  confirmCalls: number;
  closeCalls: number;
  unmount: () => void;
};

function renderListView(options: {
  chats: { id: string; title: string; updatedAt: Date | string }[];
  isCreating?: boolean;
  isDeleting?: boolean;
}): RenderedList {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  const deleteTargets: { id: string; title: string }[] = [];
  const openedChatIds: string[] = [];
  let confirmCalls = 0;
  let closeCalls = 0;

  act(() => {
    root.render(
      createElement(
        MantineProvider,
        null,
        createElement(TeamChatsListView, {
          rootClassName: "root",
          isListReady: true,
          isListLoading: false,
          isCreating: options.isCreating ?? false,
          isDeleting: options.isDeleting ?? false,
          chats: options.chats,
          openFailure: null,
          createError: null,
          listError: null,
          deleteError: null,
          openingChatId: null,
          chatToDelete: null,
          createButtonRef: { current: null },
          chatRowRefs: { current: new Map() },
          onCreateNew: () => {},
          onOpenChat: (chatId: string) => {
            openedChatIds.push(chatId);
          },
          onDeleteChat: (target: { id: string; title: string }) => {
            deleteTargets.push(target);
          },
          onRetryOpen: () => {},
          onRetryList: () => {},
          onCloseDelete: () => {
            closeCalls += 1;
          },
          onConfirmDelete: () => {
            confirmCalls += 1;
          },
        }),
      ),
    );
  });

  return {
    container,
    deleteTargets,
    openedChatIds,
    confirmCalls,
    closeCalls,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function rowButtons(row: Element): HTMLButtonElement[] {
  return [...row.querySelectorAll("button")] as HTMLButtonElement[];
}

test("each chat row carries a delete button that reports id and display title", () => {
  const view = renderListView({
    chats: [
      { id: "chat-1", title: "Rain team review", updatedAt: new Date("2026-01-02T03:04:00Z") },
      { id: "chat-2", title: "   ", updatedAt: new Date("2026-01-03T03:04:00Z") },
    ],
  });

  try {
    const rows = view.container.querySelectorAll("ul li");
    assert.equal(rows.length, 2);

    const [firstButtons, secondButtons] = [...rows].map((row) => rowButtons(row));
    assert.equal(firstButtons.length, 2, "each row has an open button and a delete button");
    const [firstDelete, secondDelete] = [firstButtons[1], secondButtons[1]];
    assert.ok(firstDelete, "expected a delete button");
    assert.equal(firstDelete.getAttribute("aria-label"), "Delete chat: Rain team review");
    assert.equal(secondDelete.getAttribute("aria-label"), "Delete chat: Untitled chat");

    act(() => {
      firstDelete.click();
      secondDelete.click();
    });

    assert.deepEqual(view.deleteTargets, [
      { id: "chat-1", title: "Rain team review" },
      { id: "chat-2", title: "Untitled chat" },
    ]);
    assert.deepEqual(view.openedChatIds, [], "the delete button must not open the chat");
  } finally {
    view.unmount();
  }
});

test("row buttons stay enabled when idle and disable while creating or deleting", () => {
  const chats = [
    { id: "chat-1", title: "Singles draft", updatedAt: new Date("2026-01-02T03:04:00Z") },
  ];

  const idle = renderListView({ chats });
  try {
    for (const button of rowButtons(idle.container.querySelector("ul li")!)) {
      assert.equal(button.disabled, false);
    }
  } finally {
    idle.unmount();
  }

  const creating = renderListView({ chats, isCreating: true });
  try {
    for (const button of rowButtons(creating.container.querySelector("ul li")!)) {
      assert.equal(button.disabled, true);
    }
  } finally {
    creating.unmount();
  }

  const deleting = renderListView({ chats, isDeleting: true });
  try {
    for (const button of rowButtons(deleting.container.querySelector("ul li")!)) {
      assert.equal(button.disabled, true);
    }
  } finally {
    deleting.unmount();
  }
});
