import classes from "#vgclaw/components/chat/Chat.module.css";
import SuggestionButtons, {
  extractMessageDisplayItems,
  type AppliedSuggestionAck,
} from "#vgclaw/components/chat/SuggestionButtons.tsx";
import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import {
  getSuggestionState,
  type SuggestionGroup,
  type TeamSuggestionControls,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import { getCurrentTeamToolDef } from "#vgclaw/lib/teams/advisor.ts";
import { Typography } from "@mantine/core";
import { clientTools, fetchServerSentEvents, type UIMessage, useChat } from "@tanstack/ai-react";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ENV } from "varlock/env";

export type TeamAdvisorContext = AdvisorContext;

export type TeamChatRef = {
  teamId: string;
  chatId: string;
};

export type ChatProps = {
  threadId: string;
  initialMessages?: Array<UIMessage>;
  className?: string;
  emptyHint?: string;
  teamAdvisor?: TeamAdvisorContext;
  teamChat?: TeamChatRef;
  teamSuggestions?: TeamSuggestionControls;
  onLoadingChange?: (isLoading: boolean) => void;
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

// Read-only tool factory: binds an execute that reads the latest advisor
// context from a mutable closure slot updated in an effect, so the client tool
// never holds a stale snapshot of the editor state and no ref is read during render.
function createAdvisorTools() {
  let latestAdvisor: TeamAdvisorContext | undefined;
  return {
    tools: clientTools(
      getCurrentTeamToolDef.client(() => {
        if (latestAdvisor === undefined) {
          throw new Error("The team editor is not available right now.");
        }
        return latestAdvisor;
      }),
    ),
    setAdvisor(next: TeamAdvisorContext | undefined) {
      latestAdvisor = next;
    },
  };
}

export default function Chat({
  threadId,
  initialMessages,
  className,
  emptyHint,
  teamAdvisor,
  teamChat,
  teamSuggestions,
  onLoadingChange,
}: Readonly<ChatProps>) {
  const [input, setInput] = useState("");
  const [lastAppliedAttempt, setLastAppliedAttempt] = useState<AppliedSuggestionAck | null>(null);
  const inputId = useId();
  const logRef = useRef<HTMLDivElement>(null);

  // Latest advisor context, reachable from callbacks that can run long after
  // the current render (client tool executions, queued sends, auto
  // continuations), so the tool always reports the in-editor roster including
  // unsaved edits instead of a snapshot captured when Chat mounted.
  const advisorRef = useRef<TeamAdvisorContext | undefined>(teamAdvisor);
  useEffect(() => {
    advisorRef.current = teamAdvisor;
  }, [teamAdvisor]);

  // Created once when teamAdvisor is available: the execute closure reads from
  // latestAdvisor, which is kept current by the effect below. Only the team
  // page passes teamAdvisor, so the tool is not declared on general chat threads.
  const hasTeamAdvisor = teamAdvisor !== undefined;
  const advisorToolBinding = useMemo(
    () => (hasTeamAdvisor ? createAdvisorTools() : undefined),
    [hasTeamAdvisor],
  );
  const advisorTools = advisorToolBinding?.tools;
  useEffect(() => {
    advisorToolBinding?.setAdvisor(teamAdvisor);
  }, [advisorToolBinding, teamAdvisor]);

  // Hook-level forwardedProps are merged into every run's request body,
  // including the auto-continuation run that follows a client tool result
  // (a per-message body only covers the message that carried it). The server
  // validates the roster as well as the format on every request. Server tools
  // can therefore analyze unsaved edits without loading a persisted team.
  const forwardedProps = useMemo(() => {
    if (teamAdvisor === undefined && teamChat === undefined) {
      return undefined;
    }
    return {
      ...(teamAdvisor !== undefined ? teamAdvisor : {}),
      ...(teamChat !== undefined ? { teamChat } : {}),
    };
  }, [teamAdvisor, teamChat]);

  const { messages, sendMessage, isLoading, error, stop } = useChat({
    connection: fetchServerSentEvents("/api/chat", {
      headers: {
        "X-Model": ENV.OPENROUTER_DEFAULT_MODEL,
      },
    }),
    threadId,
    ...(initialMessages !== undefined ? { initialMessages } : {}),
    ...(advisorTools !== undefined ? { tools: advisorTools } : {}),
    ...(forwardedProps !== undefined ? { forwardedProps } : {}),
  });

  useEffect(() => {
    onLoadingChange?.(isLoading);
    return () => {
      onLoadingChange?.(false);
    };
  }, [isLoading, onLoadingChange]);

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
    if (isLoading || error || !teamSuggestions) return;
    if (getSuggestionState(group, optionIndex, advisorRef.current) !== "ready") return;
    const option = group.options[optionIndex];
    if (!option) return;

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
          {teamChat !== undefined
            ? "Could not get a reply or save this chat. Go Back and reopen it before trying again."
            : "Could not get a reply right now. Please try again."}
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

          const advisor = advisorRef.current;
          const body =
            advisor !== undefined || teamChat !== undefined
              ? {
                  ...(advisor !== undefined ? advisor : {}),
                  ...(teamChat !== undefined ? { teamChat } : {}),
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
