import Chat from "#vgclaw/components/chat/index.tsx";
import {
  ChatSessionProvider,
  useChatSession,
  type TeamAdvisorContext,
  type TeamChatRef,
} from "#vgclaw/components/chat/ChatSession.tsx";
import classes from "#vgclaw/components/chat/TeamChats.module.css";
import type { TeamSuggestionControls } from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { UIMessage } from "@tanstack/ai-react";
import { useEffect, useId, useRef } from "react";

type DetailChat = {
  id: string;
  title: string;
  messages: UIMessage[];
};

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

type TeamChatsDetailViewProps = {
  rootClassName: string;
  activeChat: DetailChat;
  teamChatRef: TeamChatRef;
  emptyHint?: string;
  teamAdvisor?: TeamAdvisorContext;
  teamSuggestions?: TeamSuggestionControls;
  onBack: () => void;
  onSessionEnd: () => void;
};

export default function TeamChatsDetailView({
  rootClassName,
  activeChat,
  teamChatRef,
  emptyHint,
  teamAdvisor,
  teamSuggestions,
  onBack,
  onSessionEnd,
}: Readonly<TeamChatsDetailViewProps>) {
  const title = activeChat.title.trim() || "Untitled chat";

  return (
    <div className={rootClassName}>
      <ChatSessionProvider
        key={activeChat.id}
        threadId={activeChat.id}
        initialMessages={activeChat.messages}
        teamAdvisor={teamAdvisor}
        teamChat={teamChatRef}
        onSessionEnd={onSessionEnd}
      >
        <ChatDetailHeader title={title} onBack={onBack} />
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
