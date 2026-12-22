import classes from "#vgclaw/components/chat/Chat.module.css";
import {
  useChatSession,
  type TeamAdvisorContext,
  type TeamChatRef,
} from "#vgclaw/components/chat/ChatSession.tsx";
import SuggestionButtons, {
  type AppliedSuggestionAck,
} from "#vgclaw/components/chat/SuggestionButtons.tsx";
import { extractMessageDisplayItems } from "#vgclaw/components/chat/suggestion-button-values.ts";
import { isAnchoredToBottom } from "#vgclaw/components/chat/scroll-anchor.ts";
import {
  getSuggestionState,
  type SuggestionGroup,
  type TeamSuggestionControls,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import { chatModelOf } from "#vgclaw/lib/chats/attribution.ts";
import { Typography } from "@mantine/core";
import type { UIMessage } from "@tanstack/ai-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export type { TeamAdvisorContext, TeamChatRef } from "#vgclaw/components/chat/ChatSession.tsx";

export type ChatProps = {
  className?: string;
  emptyHint?: string;
  teamAdvisor?: TeamAdvisorContext;
  teamChat?: TeamChatRef;
  teamSuggestions?: TeamSuggestionControls;
};

function formatAppliedStatus(
  slot: number,
  saveStatus: TeamSuggestionControls["saveStatus"] | undefined,
): string {
  if (saveStatus === "saving") {
    return `Applied to Slot ${slot} in editor — saving…`;
  }
  if (saveStatus === "error") {
    return `Applied to Slot ${slot} in editor (not saved yet).`;
  }
  return `Applied to Slot ${slot} in editor.`;
}

type ChatMessageProps = {
  message: UIMessage;
  isLoading: boolean;
  hasError: boolean;
  teamAdvisor?: TeamAdvisorContext;
  teamSuggestions?: TeamSuggestionControls;
  lastApplied: AppliedSuggestionAck | null;
  onAttemptApply: (toolCallId: string, group: SuggestionGroup, optionIndex: number) => void;
  onAskAgain: (prompt: string) => void;
};

function ChatMessage({
  message,
  isLoading,
  hasError,
  teamAdvisor,
  teamSuggestions,
  lastApplied,
  onAttemptApply,
  onAskAgain,
}: Readonly<ChatMessageProps>) {
  const isUser = message.role === "user";
  const modelLabel = isUser ? undefined : chatModelOf(message);
  const items = extractMessageDisplayItems(message.parts);

  if (items.length === 0) {
    return null;
  }

  return (
    <>
      {items.map((item, itemIndex) => {
        if (item.kind === "text") {
          return (
            <div
              key={`${message.id}-text-${itemIndex}`}
              className={`${classes.message} ${
                isUser ? classes.messageUser : classes.messageAssistant
              }`}
            >
              <div className={classes.messageRole}>
                {isUser ? "YOU" : "ADVISOR"}
                {modelLabel !== undefined && (
                  <span className={classes.messageModel}>{modelLabel}</span>
                )}
              </div>
              {isUser ? (
                <div className={classes.messageBody}>
                  {item.parts.map((part, index) => (
                    // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- text parts are append-only in message order and are plain strings with no stable id
                    <p key={index}>{part}</p>
                  ))}
                </div>
              ) : (
                <Typography className={classes.messageBody}>
                  <Markdown remarkPlugins={[remarkGfm]} skipHtml>
                    {item.parts.join("\n\n")}
                  </Markdown>
                </Typography>
              )}
            </div>
          );
        }

        if (item.kind === "suggest-pending") {
          return (
            <div
              key={`${message.id}-suggest-${item.toolCallId}`}
              className={classes.suggestionNotice}
            >
              {isLoading
                ? "Preparing suggestion..."
                : "This suggestion is incomplete. Ask the Advisor to try again."}
            </div>
          );
        }

        if (item.kind === "suggest-error") {
          return (
            <div
              key={`${message.id}-suggest-${item.toolCallId}`}
              className={classes.suggestionNotice}
            >
              Suggestion could not be prepared.
            </div>
          );
        }

        if (item.parsed.kind === "rejected") {
          return (
            <div
              key={`${message.id}-suggest-${item.toolCallId}`}
              className={classes.suggestionNotice}
            >
              {item.parsed.message}
            </div>
          );
        }

        if (item.parsed.kind === "malformed") {
          return (
            <div
              key={`${message.id}-suggest-${item.toolCallId}`}
              className={classes.suggestionNotice}
            >
              This suggestion could not be displayed.
            </div>
          );
        }

        return (
          <SuggestionButtons
            key={`${message.id}-suggest-${item.toolCallId}`}
            toolCallId={item.toolCallId}
            group={item.parsed.group}
            classes={classes}
            teamAdvisor={teamAdvisor}
            teamSuggestions={teamSuggestions}
            disabled={!item.isComplete || isLoading || hasError}
            lastApplied={lastApplied}
            onAttemptApply={(group, optionIndex) =>
              onAttemptApply(item.toolCallId, group, optionIndex)
            }
            onAskAgain={onAskAgain}
          />
        );
      })}
    </>
  );
}

type ChatLogProps = {
  logRef: RefObject<HTMLDivElement | null>;
  anchored: boolean;
  onScroll: () => void;
  onJumpToLatest: () => void;
  messages: readonly UIMessage[];
  isLoading: boolean;
  hasError: boolean;
  emptyHint: string | undefined;
  teamAdvisor?: TeamAdvisorContext;
  teamSuggestions?: TeamSuggestionControls;
  lastApplied: AppliedSuggestionAck | null;
  onAttemptApply: (toolCallId: string, group: SuggestionGroup, optionIndex: number) => void;
  onAskAgain: (prompt: string) => void;
};

function ChatLog({
  logRef,
  anchored,
  onScroll,
  onJumpToLatest,
  messages,
  isLoading,
  hasError,
  emptyHint,
  teamAdvisor,
  teamSuggestions,
  lastApplied,
  onAttemptApply,
  onAskAgain,
}: Readonly<ChatLogProps>) {
  return (
    <div className={classes.logWrapper}>
      <div
        ref={logRef}
        role="log"
        aria-busy={isLoading ? true : undefined}
        aria-live="polite"
        aria-relevant="additions text"
        aria-label="Chat messages"
        tabIndex={0}
        className={classes.messages}
        onScroll={onScroll}
      >
        {messages.length === 0 && emptyHint ? (
          <p className={classes.emptyHint}>{emptyHint}</p>
        ) : (
          messages.map((message) => (
            <ChatMessage
              key={message.id}
              message={message}
              isLoading={isLoading}
              hasError={hasError}
              teamAdvisor={teamAdvisor}
              teamSuggestions={teamSuggestions}
              lastApplied={lastApplied}
              onAttemptApply={onAttemptApply}
              onAskAgain={onAskAgain}
            />
          ))
        )}

        {isLoading && (
          <div className={classes.streamingNotice} role="status">
            Replying...
          </div>
        )}
      </div>

      {!anchored && messages.length > 0 && (
        <button type="button" className={classes.jumpToLatest} onClick={onJumpToLatest}>
          Jump to latest ↓
        </button>
      )}
    </div>
  );
}

type ChatNoticesProps = {
  confirmedAppliedAck: AppliedSuggestionAck | null;
  saveStatus: TeamSuggestionControls["saveStatus"] | undefined;
  saveError: string | null | undefined;
  onRetrySave: (() => void) | undefined;
  hasError: boolean;
  teamChat: TeamChatRef | undefined;
};

function ChatNotices({
  confirmedAppliedAck,
  saveStatus,
  saveError,
  onRetrySave,
  hasError,
  teamChat,
}: Readonly<ChatNoticesProps>) {
  return (
    <>
      {confirmedAppliedAck && (
        <div role="status" aria-live="polite" className={classes.applyStatus}>
          {formatAppliedStatus(confirmedAppliedAck.slot, saveStatus)}
        </div>
      )}

      {saveStatus === "error" && (
        <div role="alert" className={`${classes.error} ${classes.saveErrorRow}`}>
          <span>{saveError ? `Save failed: ${saveError}` : "Could not save team changes."}</span>
          <button type="button" className={classes.retryButton} onClick={onRetrySave}>
            Retry
          </button>
        </div>
      )}

      {hasError && (
        <div role="alert" className={classes.error}>
          {teamChat === undefined
            ? "Could not get a reply right now. Please try again."
            : "Could not get a reply or save this chat. Go Back and reopen it before trying again."}
        </div>
      )}
    </>
  );
}

type ChatComposerProps = {
  inputId: string;
  input: string;
  isLoading: boolean;
  isBlank: boolean;
  onInputChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onStop: () => void;
};

function ChatComposer({
  inputId,
  input,
  isLoading,
  isBlank,
  onInputChange,
  onSubmit,
  onStop,
}: Readonly<ChatComposerProps>) {
  return (
    <form className={classes.form} onSubmit={onSubmit}>
      <label htmlFor={inputId} className={classes.srOnly}>
        Message
      </label>
      <input
        id={inputId}
        type="text"
        value={input}
        onChange={(event) => onInputChange(event.target.value)}
        placeholder="Ask a question..."
        className={classes.input}
      />
      {isLoading ? (
        <button
          type="button"
          onClick={onStop}
          className={`${classes.button} ${classes.stopButton}`}
        >
          Stop
        </button>
      ) : (
        <button
          type="submit"
          disabled={isBlank}
          className={`${classes.button} ${classes.sendButton}`}
        >
          Send
        </button>
      )}
    </form>
  );
}

function seedInputAndFocus(inputId: string, setInput: (value: string) => void, prompt: string) {
  setInput(prompt);
  document.querySelector<HTMLInputElement>(`[id="${inputId}"]`)?.focus();
}

export default function Chat({
  className,
  emptyHint,
  teamAdvisor,
  teamChat,
  teamSuggestions,
}: Readonly<ChatProps>) {
  const [input, setInput] = useState("");
  const [lastAppliedAttempt, setLastAppliedAttempt] = useState<AppliedSuggestionAck | null>(null);
  const inputId = useId();
  const logRef = useRef<HTMLDivElement>(null);
  // Default to anchored; the ref mirrors the state for the follow effect.
  const anchoredRef = useRef(true);
  const [anchored, setAnchored] = useState(true);

  // The chat session (messages, streaming state, send/stop) is owned by the
  // enclosing ChatSessionProvider, so loading state has a single owner instead
  // of being mirrored into the parent through a callback.
  const { messages, sendMessage, isLoading, error, stop } = useChatSession();

  const isBlank = input.trim() === "";
  const handleRetrySave = teamSuggestions?.onRetrySave;

  const confirmedAppliedAck = useMemo(() => {
    if (!lastAppliedAttempt || !teamAdvisor || !teamSuggestions) {
      return null;
    }

    for (const message of messages) {
      for (const item of extractMessageDisplayItems(message.parts)) {
        if (
          item.kind === "suggest-output" &&
          item.toolCallId === lastAppliedAttempt.toolCallId &&
          item.parsed.kind === "ready"
        ) {
          const state = getSuggestionState(
            item.parsed.group,
            lastAppliedAttempt.optionIndex,
            teamAdvisor,
          );
          return state === "already-matches" ? lastAppliedAttempt : null;
        }
      }
    }
    return null;
  }, [lastAppliedAttempt, messages, teamAdvisor, teamSuggestions]);

  function handleAttemptApply(toolCallId: string, group: SuggestionGroup, optionIndex: number) {
    if (isLoading || error || !teamSuggestions) {
      return;
    }
    if (getSuggestionState(group, optionIndex, teamAdvisor) !== "ready") {
      return;
    }
    const option = group.options[optionIndex];
    if (!option) {
      return;
    }

    setLastAppliedAttempt({
      toolCallId,
      optionIndex,
      slot: group.slot,
      label: option.label,
    });
    teamSuggestions.onApply(group, optionIndex);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = input.trim();
    if (isLoading || trimmed === "") {
      return;
    }

    const body =
      teamAdvisor !== undefined || teamChat !== undefined
        ? {
            ...(teamAdvisor === undefined ? {} : teamAdvisor),
            ...(teamChat === undefined ? {} : { teamChat }),
          }
        : undefined;
    sendMessage(trimmed, body ? { body } : undefined);
    setInput("");
  }

  function handleLogScroll() {
    const log = logRef.current;
    if (log === null) {
      return;
    }
    const next = isAnchoredToBottom(log.scrollTop, log.clientHeight, log.scrollHeight);
    anchoredRef.current = next;
    setAnchored(next);
  }

  function handleJumpToLatest() {
    const log = logRef.current;
    if (log !== null) {
      log.scrollTop = log.scrollHeight;
    }
    anchoredRef.current = true;
    setAnchored(true);
  }

  useEffect(() => {
    const log = logRef.current;
    if (anchoredRef.current && log) {
      log.scrollTop = log.scrollHeight;
    }
  }, [messages, isLoading]);

  return (
    <div className={className ? `${classes.root} ${className}` : classes.root}>
      <ChatLog
        logRef={logRef}
        anchored={anchored}
        onScroll={handleLogScroll}
        onJumpToLatest={handleJumpToLatest}
        messages={messages}
        isLoading={isLoading}
        hasError={Boolean(error)}
        emptyHint={emptyHint}
        teamAdvisor={teamAdvisor}
        teamSuggestions={teamSuggestions}
        lastApplied={confirmedAppliedAck}
        onAttemptApply={handleAttemptApply}
        onAskAgain={(prompt) => seedInputAndFocus(inputId, setInput, prompt)}
      />

      <ChatNotices
        confirmedAppliedAck={confirmedAppliedAck}
        saveStatus={teamSuggestions?.saveStatus}
        saveError={teamSuggestions?.saveError}
        onRetrySave={handleRetrySave}
        hasError={Boolean(error)}
        teamChat={teamChat}
      />

      <ChatComposer
        inputId={inputId}
        input={input}
        isLoading={isLoading}
        isBlank={isBlank}
        onInputChange={setInput}
        onSubmit={handleSubmit}
        onStop={stop}
      />
    </div>
  );
}
