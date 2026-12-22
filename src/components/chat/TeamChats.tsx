import TeamChatsDetailView from "#vgclaw/components/chat/TeamChatsDetailView.tsx";
import TeamChatsListView from "#vgclaw/components/chat/TeamChatsListView.tsx";
import type { ChatDeleteTarget } from "#vgclaw/components/chat/DeleteChatModal.tsx";
import { type TeamAdvisorContext, type TeamChatRef } from "#vgclaw/components/chat/ChatSession.tsx";
import classes from "#vgclaw/components/chat/TeamChats.module.css";
import {
  createTeamChat,
  deleteTeamChat,
  type getTeamChat,
  type listTeamChats,
} from "#vgclaw/lib/chats/server.ts";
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
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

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
  onDeleteModalOpenChange?: (open: boolean) => void;
};

function getFailureMessage(status: string, action: "list" | "create" | "open" | "delete"): string {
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
  if (action === "delete") {
    return "Could not delete that chat. It may have already been removed.";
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

function createDeleteChatMutationOptions(
  teamId: string,
  queryClient: ReturnType<typeof useQueryClient>,
  setActiveChatId: Dispatch<SetStateAction<string | null>>,
  setChatToDelete: Dispatch<SetStateAction<ChatDeleteTarget | null>>,
  onModalOpenChange?: (open: boolean) => void,
): UseMutationOptions<"ok", Error, string> {
  return {
    mutationFn: async (chatId: string) => {
      const result = await deleteTeamChat({ data: { teamId, chatId } });
      if (result.status !== "ok") {
        throw new Error(getFailureMessage(result.status, "delete"));
      }
      return result.status;
    },
    onSuccess: (_status, chatId) => {
      setChatToDelete(null);
      onModalOpenChange?.(false);
      // A delete can target the chat a failed detail load was retrying, so
      // drop that pending open state along with the cached row.
      setActiveChatId((current) => (current === chatId ? null : current));
      queryClient.removeQueries({ queryKey: queryKeys.teamChat(teamId, chatId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.teamChats(teamId) });
    },
  };
}

type ChatListFocus = {
  lastChatIdRef: RefObject<string | null>;
  createButtonRef: RefObject<HTMLButtonElement | null>;
  chatRowRefs: RefObject<Map<string, HTMLButtonElement>>;
};

// Returning to the list moves focus to the row just visited (or Create New);
// entering the detail view focuses Back inside ChatDetailHeader.
function useChatListFocus(activeChatId: string | null): ChatListFocus {
  const lastChatIdRef = useRef<string | null>(null);
  const createButtonRef = useRef<HTMLButtonElement | null>(null);
  const chatRowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const isListModeRef = useRef(true);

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

  return { lastChatIdRef, createButtonRef, chatRowRefs };
}

type TeamChatDeletion = {
  chatToDelete: ChatDeleteTarget | null;
  isDeleting: boolean;
  deleteError: string | null;
  handleDeleteChat: (target: ChatDeleteTarget) => void;
  handleCloseDelete: () => void;
  handleConfirmDelete: () => void;
};

function useTeamChatDeletion({
  teamId,
  queryClient,
  setActiveChatId,
  isCreating,
  openingChatId,
  onModalOpenChange,
}: Readonly<{
  teamId: string;
  queryClient: ReturnType<typeof useQueryClient>;
  setActiveChatId: Dispatch<SetStateAction<string | null>>;
  isCreating: boolean;
  openingChatId: string | null;
  onModalOpenChange?: (open: boolean) => void;
}>): TeamChatDeletion {
  // The chat pending deletion confirmation, or null when the modal is closed.
  const [chatToDelete, setChatToDelete] = useState<ChatDeleteTarget | null>(null);

  const deleteChatMutation = useMutation(
    createDeleteChatMutationOptions(
      teamId,
      queryClient,
      setActiveChatId,
      setChatToDelete,
      onModalOpenChange,
    ),
  );

  const isDeleting = deleteChatMutation.isPending;
  const deleteError = deleteChatMutation.isError
    ? getErrorMessage(deleteChatMutation.error, "Could not delete that chat. Please try again.")
    : null;

  // Modal-open changes are reported to the host page (the team editor), which
  // suppresses its own Escape handling for the mobile advisor dialog while a
  // modal inside the advisor is open.
  function handleDeleteChat(target: ChatDeleteTarget) {
    if (isCreating || isDeleting || openingChatId !== null) {
      return;
    }
    // Clear any stale delete error so the modal opens clean.
    deleteChatMutation.reset();
    setChatToDelete(target);
    onModalOpenChange?.(true);
  }

  function handleCloseDelete() {
    if (isDeleting) {
      return;
    }
    deleteChatMutation.reset();
    setChatToDelete(null);
    onModalOpenChange?.(false);
  }

  function handleConfirmDelete() {
    if (isDeleting || chatToDelete === null) {
      return;
    }
    deleteChatMutation.mutate(chatToDelete.id);
  }

  return {
    chatToDelete,
    isDeleting,
    deleteError,
    handleDeleteChat,
    handleCloseDelete,
    handleConfirmDelete,
  };
}

export default function TeamChats({
  teamId,
  className,
  emptyHint,
  teamAdvisor,
  teamSuggestions,
  onDeleteModalOpenChange,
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

  const deletion = useTeamChatDeletion({
    teamId,
    queryClient,
    setActiveChatId,
    isCreating,
    openingChatId,
    onModalOpenChange: onDeleteModalOpenChange,
  });

  const openFailure = getOpenFailure(activeChatId, detailQuery, detailResult);
  const listError = getListError(chatsQuery, chatsResult);
  const isListLoading = chatsQuery.isPending;
  const isListReady = !isListLoading && listError === null;

  const { lastChatIdRef, createButtonRef, chatRowRefs } = useChatListFocus(activeChatId);

  function handleCreateNew() {
    if (isCreating) {
      return;
    }
    // Clear any failed-open state so the list shows a single clear error at a time.
    setActiveChatId(null);
    createChatMutation.mutate();
  }

  function handleOpenChat(chatId: string) {
    if (isCreating || deletion.isDeleting || openingChatId !== null) {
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
      isDeleting={deletion.isDeleting}
      chats={chats}
      openFailure={openFailure}
      createError={createError}
      listError={listError}
      deleteError={deletion.deleteError}
      openingChatId={openingChatId}
      chatToDelete={deletion.chatToDelete}
      createButtonRef={createButtonRef}
      chatRowRefs={chatRowRefs}
      onCreateNew={handleCreateNew}
      onOpenChat={handleOpenChat}
      onDeleteChat={deletion.handleDeleteChat}
      onRetryOpen={() => void detailQuery.refetch()}
      onRetryList={() => void chatsQuery.refetch()}
      onCloseDelete={deletion.handleCloseDelete}
      onConfirmDelete={deletion.handleConfirmDelete}
    />
  );
}
