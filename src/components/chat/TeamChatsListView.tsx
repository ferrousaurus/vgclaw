import classes from "#vgclaw/components/chat/TeamChats.module.css";
import type { RefObject } from "react";

type ChatListEntry = {
  id: string;
  title: string;
  updatedAt: Date | string;
};

const chatTimestampFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatChatTimestamp(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return chatTimestampFormatter.format(date);
}

type ChatListRowProps = {
  chat: ChatListEntry;
  isOpeningThis: boolean;
  disabled: boolean;
  chatRowRefs: RefObject<Map<string, HTMLButtonElement>>;
  onOpenChat: (chatId: string) => void;
};

function ChatListRow({
  chat,
  isOpeningThis,
  disabled,
  chatRowRefs,
  onOpenChat,
}: Readonly<ChatListRowProps>) {
  const title = chat.title.trim() || "Untitled chat";
  const timestamp = formatChatTimestamp(chat.updatedAt);

  return (
    <li>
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
        disabled={disabled}
        onClick={() => {
          onOpenChat(chat.id);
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
}

type TeamChatsListViewProps = {
  rootClassName: string;
  isListReady: boolean;
  isListLoading: boolean;
  isCreating: boolean;
  chats: ChatListEntry[];
  openFailure: string | null;
  createError: string | null;
  listError: string | null;
  openingChatId: string | null;
  createButtonRef: RefObject<HTMLButtonElement | null>;
  chatRowRefs: RefObject<Map<string, HTMLButtonElement>>;
  onCreateNew: () => void;
  onOpenChat: (chatId: string) => void;
  onRetryOpen: () => void;
  onRetryList: () => void;
};

export default function TeamChatsListView({
  rootClassName,
  isListReady,
  isListLoading,
  isCreating,
  chats,
  openFailure,
  createError,
  listError,
  openingChatId,
  createButtonRef,
  chatRowRefs,
  onCreateNew,
  onOpenChat,
  onRetryOpen,
  onRetryList,
}: Readonly<TeamChatsListViewProps>) {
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
          onClick={onCreateNew}
        >
          {isCreating ? "Creating..." : "Create New"}
        </button>
      </div>

      {openFailure && (
        <div role="alert" className={classes.errorBox}>
          <span>{openFailure}</span>
          <button type="button" className={classes.retryButton} onClick={onRetryOpen}>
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
            <button type="button" className={classes.retryButton} onClick={onRetryList}>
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
            {chats.map((chat) => (
              <ChatListRow
                key={chat.id}
                chat={chat}
                isOpeningThis={openingChatId === chat.id}
                disabled={isCreating || openingChatId !== null}
                chatRowRefs={chatRowRefs}
                onOpenChat={onOpenChat}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
