import classes from "#vgclaw/components/chat/Chat.module.css";
import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import { getCurrentTeamToolDef } from "#vgclaw/lib/teams/advisor.ts";
import { Typography } from "@mantine/core";
import { clientTools, fetchServerSentEvents, type UIMessage, useChat } from "@tanstack/ai-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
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
  onLoadingChange?: (isLoading: boolean) => void;
};

// Read-only tool factory: binds an execute that reads the latest advisor
// context through a getter, so the client tool never holds a stale snapshot
// of the editor state. Module scope keeps render-phase ref access out of the
// component.
function createAdvisorTools(getAdvisor: () => TeamAdvisorContext | undefined) {
  return clientTools(
    getCurrentTeamToolDef.client(() => {
      const advisor = getAdvisor();
      if (advisor === undefined) {
        throw new Error("The team editor is not available right now.");
      }
      return advisor;
    }),
  );
}

export default function Chat({
  threadId,
  initialMessages,
  className,
  emptyHint,
  teamAdvisor,
  teamChat,
  onLoadingChange,
}: Readonly<ChatProps>) {
  const [input, setInput] = useState("");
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

  // Created once after mount: the execute closure reads advisorRef through the
  // getter, so it never goes stale. Only the team page passes teamAdvisor, so
  // the tool is not declared on general chat threads.
  const [advisorTools, setAdvisorTools] = useState<
    ReturnType<typeof createAdvisorTools> | undefined
  >(undefined);
  useEffect(() => {
    if (advisorTools === undefined && teamAdvisor !== undefined) {
      setAdvisorTools(createAdvisorTools(() => advisorRef.current));
    }
  }, [advisorTools, teamAdvisor]);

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
            const textParts = message.parts.flatMap((part) =>
              part.type === "text" && part.content.length > 0 ? [part.content] : [],
            );

            if (textParts.length === 0) {
              return null;
            }

            return (
              <div
                key={message.id}
                className={`${classes.message} ${
                  isUser ? classes.messageUser : classes.messageAssistant
                }`}
              >
                <div className={classes.messageRole}>{isUser ? "YOU" : "ADVISOR"}</div>
                {isUser ? (
                  <div className={classes.messageBody}>
                    {textParts.map((part, index) => (
                      <p key={index}>{part}</p>
                    ))}
                  </div>
                ) : (
                  <Typography className={classes.messageBody}>
                    <Markdown remarkPlugins={[remarkGfm]} skipHtml>
                      {textParts.join("\n\n")}
                    </Markdown>
                  </Typography>
                )}
              </div>
            );
          })
        )}

        {isLoading && (
          <div className={classes.streamingNotice} role="status">
            Replying...
          </div>
        )}
      </div>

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
