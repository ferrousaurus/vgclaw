import Chat from "#vgclaw/components/chat/index.tsx";
import {
  ChatSessionProvider,
  useChatSession,
  type TeamAdvisorContext,
} from "#vgclaw/components/chat/ChatSession.tsx";
import classes from "#vgclaw/components/chat/TeamChats.module.css";
import { createTeamChat } from "#vgclaw/lib/chats/server.ts";
import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import { teamChatDetailOptions, teamChatsOptions } from "#vgclaw/lib/queries.ts";
import type { TeamSuggestionControls } from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { UIMessage } from "@tanstack/ai-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";

export type TeamChatSummary = {
  id: string;
  title: string;
  updatedAt: Date | string;
};

export type TeamChatDetail = TeamChatSummary & {
  messages: UIMessage[];
};

type SerializedTeamChat = TeamChatSummary & {
  messagesJson: string;
};

function toTeamChatDetail(chat: SerializedTeamChat): TeamChatDetail {
  return {
    id: chat.id,
    title: chat.title,
    updatedAt: chat.updatedAt,
    messages: JSON.parse(chat.messagesJson) as UIMessage[],
  };
}

export type TeamChatsProps = {
  teamId: string;
  className?: string;
  emptyHint?: string;
  teamAdvisor?: TeamAdvisorContext;
  teamSuggestions?: TeamSuggestionControls;
};

function getFailureMessage(status: string, action: "list" | "create" | "open"): string {
  if (status === "unauthenticated") {
    return "Please log in to view and save team chats.";
  }
  if (status === "forbidden") {
    return "You do not have access to this team's chats.";
  }
  if (action === "create") {
    return "Could not create a new chat. Please try again.";
  }
  if (action === "open") {
    return "Could not load that chat. Please try again.";
  }
  return "Could not load saved chats. Please try again.";
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

function formatChatTimestamp(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

// Detail-view header. Lives inside the ChatSessionProvider so the Back button
// reads streaming state straight from the chat session: loading state has one
// owner and no callback mirroring.
function ChatDetailHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const { isLoading } = useChatSession();
  const streamingHintId = useId();
  const backButtonRef = useRef<HTMLButtonElement | null>(null);

  // Focus Back when a chat opens (the list-return focus is handled in TeamChats).
  useEffect(() => {
    backButtonRef.current?.focus();
  }, []);

  return (
    <>
      <div className={classes.subBar}>
        <button
          ref={backButtonRef}
          type="button"
          className={`${classes.subBarButton} ${classes.backButton}`}
          disabled={isLoading}
          aria-describedby={isLoading ? streamingHintId : undefined}
          onClick={onBack}
        >
          ← Back
        </button>
        <h3 className={classes.subBarTitle} title={title}>
          {title}
        </h3>
      </div>

      {isLoading && (
        <div id={streamingHintId} className={classes.streamingHint} role="status">
          Reply in progress — wait or click Stop before going back.
        </div>
      )}
    </>
  );
}

export default function TeamChats({
  teamId,
  className,
  emptyHint,
  teamAdvisor,
  teamSuggestions,
}: Readonly<TeamChatsProps>) {
  // Null chat id means the list view; a set chat id opens (or is opening) that chat.
  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  const queryClient = useQueryClient();

  const chatsQuery = useQuery(teamChatsOptions(teamId));
  const chatsResult = chatsQuery.data;
  const chats = chatsResult?.status === "ok" ? chatsResult.chats : [];

  const detailQuery = useQuery({
    ...teamChatDetailOptions(teamId, activeChatId ?? ""),
    enabled: activeChatId !== null,
  });
  const detailResult = detailQuery.data;
  const activeChat = useMemo(
    () => (detailResult?.status === "ok" ? toTeamChatDetail(detailResult.chat) : null),
    [detailResult],
  );

  const createChatMutation = useMutation({
    mutationFn: async () => {
      const result = await createTeamChat({ data: { teamId } });
      if (result.status !== "ok") {
        throw new Error(getFailureMessage(result.status, "create"));
      }
      return result.chat;
    },
    onSuccess: (chat) => {
      // Seed the detail cache so the new chat opens without a second fetch.
      queryClient.setQueryData(queryKeys.teamChat(teamId, chat.id), { status: "ok", chat });
      setActiveChatId(chat.id);
    },
  });

  const isCreating = createChatMutation.isPending;
  const createError = createChatMutation.isError
    ? getErrorMessage(createChatMutation.error, "Could not create a new chat. Please try again.")
    : null;

  const isDetailPending = activeChatId !== null && detailQuery.isPending;
  const openingChatId = isDetailPending ? activeChatId : null;

  let openFailure: string | null = null;
  if (activeChatId !== null && !detailQuery.isPending) {
    if (detailQuery.isError) {
      openFailure = getErrorMessage(
        detailQuery.error,
        "Could not load that chat. Please try again.",
      );
    } else if (detailResult && detailResult.status !== "ok") {
      openFailure = getFailureMessage(detailResult.status, "open");
    }
  }

  let listError: string | null = null;
  if (chatsQuery.isError) {
    listError = getErrorMessage(chatsQuery.error, "Could not load saved chats. Please try again.");
  } else if (chatsResult && chatsResult.status !== "ok") {
    listError = getFailureMessage(chatsResult.status, "list");
  }
  const isListLoading = chatsQuery.isPending;
  const isListReady = !isListLoading && listError === null;

  const lastChatIdRef = useRef<string | null>(null);
  const createButtonRef = useRef<HTMLButtonElement | null>(null);
  const chatRowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const isListModeRef = useRef(true);

  // Returning to the list moves focus to the row just visited (or Create New);
  // entering the detail view focuses Back inside ChatDetailHeader.
  useEffect(() => {
    const wasListMode = isListModeRef.current;
    isListModeRef.current = activeChatId === null;
    if (wasListMode || activeChatId !== null) {
      return;
    }

    const frameId = requestAnimationFrame(() => {
      const lastId = lastChatIdRef.current;
      const rowButton = lastId ? chatRowRefs.current.get(lastId) : undefined;
      if (rowButton) {
        rowButton.focus();
      } else {
        createButtonRef.current?.focus();
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [activeChatId]);

  function handleCreateNew() {
    if (isCreating) {
      return;
    }
    // Clear any failed-open state so the list shows a single clear error at a time.
    setActiveChatId(null);
    createChatMutation.mutate();
  }

  function handleOpenChat(chatId: string) {
    if (isCreating || openingChatId !== null) {
      return;
    }
    // Match the old behavior of clearing a stale create error when opening a chat.
    createChatMutation.reset();
    setActiveChatId(chatId);
  }

  function handleBack() {
    lastChatIdRef.current = activeChatId;
    createChatMutation.reset();
    setActiveChatId(null);
    // Titles and timestamps change as chats are used; refresh the list in the
    // background while the cached list stays visible.
    void queryClient.invalidateQueries({ queryKey: queryKeys.teamChats(teamId) });
  }

  const teamChatRef = useMemo(
    () => (activeChat ? { teamId, chatId: activeChat.id } : undefined),
    [teamId, activeChat],
  );

  const rootClassName = className ? `${classes.root} ${className}` : classes.root;

  if (activeChat && teamChatRef) {
    const title = activeChat.title.trim() || "Untitled chat";
    return (
      <div className={rootClassName}>
        <ChatSessionProvider
          key={activeChat.id}
          threadId={activeChat.id}
          initialMessages={activeChat.messages}
          teamAdvisor={teamAdvisor}
          teamChat={teamChatRef}
          onSessionEnd={() => {
            // The server owns the saved transcript (it persists every
            // delivered chunk before the browser sees it), so mark the
            // detail stale instead of writing local state back: a session
            // that ended in an error may hold messages the server never
            // persisted, and reopening must converge on server truth.
            void queryClient.invalidateQueries({
              queryKey: queryKeys.teamChat(teamId, activeChat.id),
            });
          }}
        >
          <ChatDetailHeader title={title} onBack={handleBack} />
          <Chat
            className={classes.detailChat}
            emptyHint={emptyHint}
            teamAdvisor={teamAdvisor}
            teamChat={teamChatRef}
            teamSuggestions={teamSuggestions}
          />
        </ChatSessionProvider>
      </div>
    );
  }

  return (
    <div className={rootClassName}>
      <div className={classes.subBar}>
        <h3 className={classes.subBarTitle}>
          {isListReady ? `SAVED CHATS (${chats.length})` : "SAVED CHATS"}
        </h3>
        <button
          ref={createButtonRef}
          type="button"
          className={`${classes.subBarButton} ${classes.createButton}`}
          disabled={isCreating}
          onClick={handleCreateNew}
        >
          {isCreating ? "Creating..." : "Create New"}
        </button>
      </div>

      {openFailure && (
        <div role="alert" className={classes.errorBox}>
          <span>{openFailure}</span>
          <button
            type="button"
            className={classes.retryButton}
            onClick={() => {
              void detailQuery.refetch();
            }}
          >
            Retry
          </button>
        </div>
      )}

      {createError && (
        <div role="alert" className={classes.errorBox}>
          <span>{createError}</span>
        </div>
      )}

      <div className={classes.listSurface}>
        {isListLoading && chats.length === 0 && (
          <p className={classes.noticeBox} role="status">
            Loading chats...
          </p>
        )}

        {listError !== null && (
          <div role="alert" className={classes.errorBox}>
            <span>{listError}</span>
            <button
              type="button"
              className={classes.retryButton}
              onClick={() => {
                void chatsQuery.refetch();
              }}
            >
              Retry
            </button>
          </div>
        )}

        {isListReady && chats.length === 0 && (
          <p className={classes.noticeBox}>
            No saved chats yet. Click Create New to start a conversation with the AI Advisor.
          </p>
        )}

        {chats.length > 0 && (
          <ul className={classes.chatList} aria-label="Saved team chats">
            {chats.map((chat) => {
              const title = chat.title.trim() || "Untitled chat";
              const timestamp = formatChatTimestamp(chat.updatedAt);
              const isOpeningThis = openingChatId === chat.id;

              return (
                <li key={chat.id}>
                  <button
                    ref={(node) => {
                      if (node) {
                        chatRowRefs.current.set(chat.id, node);
                      } else {
                        chatRowRefs.current.delete(chat.id);
                      }
                    }}
                    type="button"
                    className={classes.chatRow}
                    disabled={isCreating || openingChatId !== null}
                    onClick={() => {
                      handleOpenChat(chat.id);
                    }}
                  >
                    <span className={classes.chatCursor} aria-hidden="true">
                      ▶
                    </span>
                    <span className={classes.chatRowBody}>
                      <span className={classes.chatRowTitle}>{title}</span>
                      <span className={classes.chatRowMeta}>
                        {isOpeningThis ? "Opening..." : timestamp || "Saved chat"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
