import classes from "#vgclaw/components/chat/Chat.module.css";
import {
  useChatSession,
  type TeamAdvisorContext,
  type TeamChatRef,
} from "#vgclaw/components/chat/ChatSession.tsx";
import SuggestionButtons, {
  extractMessageDisplayItems,
  type AppliedSuggestionAck,
} from "#vgclaw/components/chat/SuggestionButtons.tsx";
import {
  getSuggestionState,
  type SuggestionGroup,
  type TeamSuggestionControls,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import { Typography } from "@mantine/core";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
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

  // The chat session (messages, streaming state, send/stop) is owned by the
  // enclosing ChatSessionProvider, so loading state has a single owner instead
  // of being mirrored into the parent through a callback.
  const { messages, sendMessage, isLoading, error, stop } = useChatSession();

  const isBlank = input.trim() === "";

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

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  return (
    <div className={className ? `${classes.root} ${className}` : classes.root}>
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-label="Chat messages"
        tabIndex={0}
        className={classes.messages}
      >
        {messages.length === 0 && emptyHint ? (
          <p className={classes.emptyHint}>{emptyHint}</p>
        ) : (
          messages.map((message) => {
            const isUser = message.role === "user";
            const items = extractMessageDisplayItems(message.parts);

            if (items.length === 0) {
              return null;
            }

            return (
              <Fragment key={message.id}>
                {items.map((item, itemIndex) => {
                  if (item.kind === "text") {
                    return (
                      <div
                        key={`${message.id}-text-${itemIndex}`}
                        className={`${classes.message} ${
                          isUser ? classes.messageUser : classes.messageAssistant
                        }`}
                      >
                        <div className={classes.messageRole}>{isUser ? "YOU" : "ADVISOR"}</div>
                        {isUser ? (
                          <div className={classes.messageBody}>
                            {item.parts.map((part, index) => (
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
                      disabled={!item.isComplete || isLoading || Boolean(error)}
                      lastApplied={confirmedAppliedAck}
                      onAttemptApply={(group, optionIndex) =>
                        handleAttemptApply(item.toolCallId, group, optionIndex)
                      }
                    />
                  );
                })}
              </Fragment>
            );
          })
        )}

        {isLoading && (
          <div className={classes.streamingNotice} role="status">
            Replying...
          </div>
        )}
      </div>

      {confirmedAppliedAck && (
        <div role="status" aria-live="polite" className={classes.applyStatus}>
          {formatAppliedStatus(confirmedAppliedAck.slot, teamSuggestions?.saveStatus)}
        </div>
      )}

      {teamSuggestions?.saveStatus === "error" && (
        <div role="alert" className={`${classes.error} ${classes.saveErrorRow}`}>
          <span>
            {teamSuggestions.saveError
              ? `Save failed: ${teamSuggestions.saveError}`
              : "Could not save team changes."}
          </span>
          <button
            type="button"
            className={classes.retryButton}
            onClick={teamSuggestions.onRetrySave}
          >
            Retry
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className={classes.error}>
          {teamChat === undefined
            ? "Could not get a reply right now. Please try again."
            : "Could not get a reply or save this chat. Go Back and reopen it before trying again."}
        </div>
      )}

      <form
        className={classes.form}
        onSubmit={(event) => {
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
        }}
      >
        <label htmlFor={inputId} className={classes.srOnly}>
          Message
        </label>
        <input
          id={inputId}
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask a question..."
          className={classes.input}
        />
        {isLoading ? (
          <button
            type="button"
            onClick={stop}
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
    </div>
  );
}
