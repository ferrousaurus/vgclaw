import TeamChatsDetailView from "#vgclaw/components/chat/TeamChatsDetailView.tsx";
import TeamChatsListView from "#vgclaw/components/chat/TeamChatsListView.tsx";
import { type TeamAdvisorContext, type TeamChatRef } from "#vgclaw/components/chat/ChatSession.tsx";
import classes from "#vgclaw/components/chat/TeamChats.module.css";
import { createTeamChat, type getTeamChat, type listTeamChats } from "#vgclaw/lib/chats/server.ts";
import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import { teamChatDetailOptions, teamChatsOptions } from "#vgclaw/lib/queries.ts";
import type { TeamSuggestionControls } from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { UIMessage } from "@tanstack/ai-react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";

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

type ChatsResult = Awaited<ReturnType<typeof listTeamChats>>;
type ChatDetailResult = Awaited<ReturnType<typeof getTeamChat>>;

type DetailQueryState = {
  isPending: boolean;
  isError: boolean;
  error: unknown;
};

type ListQueryState = {
  isError: boolean;
  error: unknown;
};

function getOpenFailure(
  activeChatId: string | null,
  detailQuery: DetailQueryState,
  detailResult: ChatDetailResult | undefined,
): string | null {
  if (activeChatId === null || detailQuery.isPending) {
    return null;
  }
  if (detailQuery.isError) {
    return getErrorMessage(detailQuery.error, "Could not load that chat. Please try again.");
  }
  if (detailResult && detailResult.status !== "ok") {
    return getFailureMessage(detailResult.status, "open");
  }
  return null;
}

function getListError(
  chatsQuery: ListQueryState,
  chatsResult: ChatsResult | undefined,
): string | null {
  if (chatsQuery.isError) {
    return getErrorMessage(chatsQuery.error, "Could not load saved chats. Please try again.");
  }
  if (chatsResult && chatsResult.status !== "ok") {
    return getFailureMessage(chatsResult.status, "list");
  }
  return null;
}

type CreatedTeamChat = Extract<
  Awaited<ReturnType<typeof createTeamChat>>,
  { status: "ok" }
>["chat"];

function createCreateChatMutationOptions(
  teamId: string,
  queryClient: ReturnType<typeof useQueryClient>,
  setActiveChatId: Dispatch<SetStateAction<string | null>>,
): UseMutationOptions<CreatedTeamChat, Error, void> {
  return {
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
  };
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

  const createChatMutation = useMutation(
    createCreateChatMutationOptions(teamId, queryClient, setActiveChatId),
  );

  const isCreating = createChatMutation.isPending;
  const createError = createChatMutation.isError
    ? getErrorMessage(createChatMutation.error, "Could not create a new chat. Please try again.")
    : null;

  const isDetailPending = activeChatId !== null && detailQuery.isPending;
  const openingChatId = isDetailPending ? activeChatId : null;

  const openFailure = getOpenFailure(activeChatId, detailQuery, detailResult);
  const listError = getListError(chatsQuery, chatsResult);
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

  const teamChatRef: TeamChatRef | undefined = useMemo(
    () => (activeChat ? { teamId, chatId: activeChat.id } : undefined),
    [teamId, activeChat],
  );

  const rootClassName = className ? `${classes.root} ${className}` : classes.root;

  if (activeChat && teamChatRef) {
    return (
      <TeamChatsDetailView
        rootClassName={rootClassName}
        activeChat={activeChat}
        teamChatRef={teamChatRef}
        emptyHint={emptyHint}
        teamAdvisor={teamAdvisor}
        teamSuggestions={teamSuggestions}
        onBack={handleBack}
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
      />
    );
  }

  return (
    <TeamChatsListView
      rootClassName={rootClassName}
      isListReady={isListReady}
      isListLoading={isListLoading}
      isCreating={isCreating}
      chats={chats}
      openFailure={openFailure}
      createError={createError}
      listError={listError}
      openingChatId={openingChatId}
      createButtonRef={createButtonRef}
      chatRowRefs={chatRowRefs}
      onCreateNew={handleCreateNew}
      onOpenChat={handleOpenChat}
      onRetryOpen={() => void detailQuery.refetch()}
      onRetryList={() => void chatsQuery.refetch()}
    />
  );
}
