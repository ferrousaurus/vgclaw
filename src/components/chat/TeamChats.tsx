import Chat, { type TeamAdvisorContext } from "#vgclaw/components/chat/index.tsx";
import classes from "#vgclaw/components/chat/TeamChats.module.css";
import { createTeamChat, getTeamChat, listTeamChats } from "#vgclaw/lib/chats/server.ts";
import type { TeamSuggestionControls } from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { UIMessage } from "@tanstack/ai-react";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

export type TeamChatSummary = {
  id: string;
  title: string;
  updatedAt: Date | string;
};

export type TeamChatDetail = TeamChatSummary & {
  messages: Array<UIMessage>;
};

type SerializedTeamChat = TeamChatSummary & {
  messagesJson: string;
};

function toTeamChatDetail(chat: SerializedTeamChat): TeamChatDetail {
  return {
    id: chat.id,
    title: chat.title,
    updatedAt: chat.updatedAt,
    messages: JSON.parse(chat.messagesJson) as Array<UIMessage>,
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

export default function TeamChats({
  teamId,
  className,
  emptyHint,
  teamAdvisor,
  teamSuggestions,
}: Readonly<TeamChatsProps>) {
  const [view, setView] = useState<"list" | "detail">("list");
  const [chats, setChats] = useState<Array<TeamChatSummary>>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "error">("loading");
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{
    message: string;
    retryChatId?: string;
  } | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [loadingChatId, setLoadingChatId] = useState<string | null>(null);
  const [activeChat, setActiveChat] = useState<TeamChatDetail | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const listTeamChatsFn = useServerFn(listTeamChats);
  const createTeamChatFn = useServerFn(createTeamChat);
  const getTeamChatFn = useServerFn(getTeamChat);

  const isMountedRef = useRef(true);
  const isCreatingRef = useRef(false);
  const listRequestIdRef = useRef(0);
  const detailRequestIdRef = useRef(0);
  const lastChatIdRef = useRef<string | null>(null);
  const createButtonRef = useRef<HTMLButtonElement | null>(null);
  const backButtonRef = useRef<HTMLButtonElement | null>(null);
  const chatRowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const previousViewRef = useRef<"list" | "detail">("list");

  const streamingHintId = useId();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchChats = useCallback(async () => {
    const requestId = ++listRequestIdRef.current;

    try {
      const result = await listTeamChatsFn({ data: { teamId } });
      if (!isMountedRef.current || requestId !== listRequestIdRef.current) return;

      if (result.status !== "ok") {
        setListStatus("error");
        setListError(getFailureMessage(result.status, "list"));
        return;
      }

      setChats(result.chats);
      setListStatus("ready");
      setListError(null);
    } catch (error) {
      if (!isMountedRef.current || requestId !== listRequestIdRef.current) return;
      setListStatus("error");
      setListError(
        error instanceof Error && error.message
          ? error.message
          : "Could not load saved chats. Please try again.",
      );
    }
  }, [listTeamChatsFn, teamId]);

  const refreshChats = useCallback(() => {
    setListStatus("loading");
    setListError(null);
    void fetchChats();
  }, [fetchChats]);

  useEffect(() => {
    // fetchChats only updates state asynchronously after awaiting listTeamChatsFn.
    // oxlint-disable-next-line react/set-state-in-effect
    void fetchChats();
  }, [fetchChats]);

  useEffect(() => {
    const prev = previousViewRef.current;
    previousViewRef.current = view;
    if (prev === view) return;

    const frameId = requestAnimationFrame(() => {
      if (view === "detail") {
        backButtonRef.current?.focus();
      } else {
        const lastId = lastChatIdRef.current;
        const rowButton = lastId ? chatRowRefs.current.get(lastId) : undefined;
        if (rowButton) {
          rowButton.focus();
        } else {
          createButtonRef.current?.focus();
        }
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [view]);

  async function handleCreateNew() {
    if (isCreatingRef.current) return;
    isCreatingRef.current = true;
    setIsCreating(true);
    setActionError(null);

    const detailRequestId = ++detailRequestIdRef.current;
    setLoadingChatId(null);

    try {
      const result = await createTeamChatFn({ data: { teamId } });
      if (!isMountedRef.current || detailRequestId !== detailRequestIdRef.current) return;

      if (result.status !== "ok") {
        setActionError({ message: getFailureMessage(result.status, "create") });
        return;
      }

      setActiveChat(toTeamChatDetail(result.chat));
      setIsStreaming(false);
      setView("detail");
    } catch (error) {
      if (!isMountedRef.current || detailRequestId !== detailRequestIdRef.current) return;
      setActionError({
        message:
          error instanceof Error && error.message
            ? error.message
            : "Could not create a new chat. Please try again.",
      });
    } finally {
      isCreatingRef.current = false;
      if (isMountedRef.current) {
        setIsCreating(false);
      }
    }
  }

  async function handleOpenChat(chatId: string) {
    if (isCreatingRef.current) return;
    const requestId = ++detailRequestIdRef.current;
    setLoadingChatId(chatId);
    setActionError(null);

    try {
      const result = await getTeamChatFn({ data: { teamId, chatId } });
      if (!isMountedRef.current || requestId !== detailRequestIdRef.current) return;

      if (result.status !== "ok") {
        setLoadingChatId(null);
        setActionError({
          message: getFailureMessage(result.status, "open"),
          retryChatId: chatId,
        });
        return;
      }

      setLoadingChatId(null);
      setActiveChat(toTeamChatDetail(result.chat));
      setIsStreaming(false);
      setView("detail");
    } catch (error) {
      if (!isMountedRef.current || requestId !== detailRequestIdRef.current) return;
      setLoadingChatId(null);
      setActionError({
        message:
          error instanceof Error && error.message
            ? error.message
            : "Could not load that chat. Please try again.",
        retryChatId: chatId,
      });
    }
  }

  function handleBack() {
    if (isStreaming) return;
    lastChatIdRef.current = activeChat?.id ?? null;
    detailRequestIdRef.current += 1;
    setLoadingChatId(null);
    setActionError(null);
    setActiveChat(null);
    setView("list");
    refreshChats();
  }

  const teamChatRef = useMemo(
    () => (activeChat ? { teamId, chatId: activeChat.id } : undefined),
    [teamId, activeChat],
  );

  const rootClassName = className ? `${classes.root} ${className}` : classes.root;

  if (view === "detail" && activeChat) {
    const title = activeChat.title.trim() || "Untitled chat";
    return (
      <div className={rootClassName}>
        <div className={classes.subBar}>
          <button
            ref={backButtonRef}
            type="button"
            className={`${classes.subBarButton} ${classes.backButton}`}
            disabled={isStreaming}
            aria-describedby={isStreaming ? streamingHintId : undefined}
            onClick={handleBack}
          >
            ← Back
          </button>
          <h3 className={classes.subBarTitle} title={title}>
            {title}
          </h3>
        </div>

        {isStreaming && (
          <div id={streamingHintId} className={classes.streamingHint} role="status">
            Reply in progress — wait or click Stop before going back.
          </div>
        )}

        <Chat
          key={activeChat.id}
          threadId={activeChat.id}
          initialMessages={activeChat.messages}
          className={classes.detailChat}
          emptyHint={emptyHint}
          teamAdvisor={teamAdvisor}
          teamChat={teamChatRef}
          teamSuggestions={teamSuggestions}
          onLoadingChange={setIsStreaming}
        />
      </div>
    );
  }

  return (
    <div className={rootClassName}>
      <div className={classes.subBar}>
        <h3 className={classes.subBarTitle}>
          {listStatus === "ready" ? `SAVED CHATS (${chats.length})` : "SAVED CHATS"}
        </h3>
        <button
          ref={createButtonRef}
          type="button"
          className={`${classes.subBarButton} ${classes.createButton}`}
          disabled={isCreating}
          onClick={() => {
            void handleCreateNew();
          }}
        >
          {isCreating ? "Creating..." : "Create New"}
        </button>
      </div>

      {actionError && (
        <div role="alert" className={classes.errorBox}>
          <span>{actionError.message}</span>
          {actionError.retryChatId && (
            <button
              type="button"
              className={classes.retryButton}
              onClick={() => {
                if (actionError.retryChatId) {
                  void handleOpenChat(actionError.retryChatId);
                }
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className={classes.listSurface}>
        {listStatus === "loading" && chats.length === 0 && (
          <p className={classes.noticeBox} role="status">
            Loading chats...
          </p>
        )}

        {listStatus === "error" && (
          <div role="alert" className={classes.errorBox}>
            <span>{listError ?? "Could not load saved chats."}</span>
            <button type="button" className={classes.retryButton} onClick={refreshChats}>
              Retry
            </button>
          </div>
        )}

        {listStatus === "ready" && chats.length === 0 && (
          <p className={classes.noticeBox}>
            No saved chats yet. Click Create New to start a conversation with the AI Advisor.
          </p>
        )}

        {chats.length > 0 && (
          <ul className={classes.chatList} aria-label="Saved team chats">
            {chats.map((chat) => {
              const title = chat.title.trim() || "Untitled chat";
              const timestamp = formatChatTimestamp(chat.updatedAt);
              const isOpeningThis = loadingChatId === chat.id;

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
                    disabled={isCreating || loadingChatId !== null}
                    onClick={() => {
                      void handleOpenChat(chat.id);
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
