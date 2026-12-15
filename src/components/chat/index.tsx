import classes from "#vgclaw/components/chat/Chat.module.css";
import { Typography } from "@mantine/core";
import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";
import { useEffect, useId, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export type ChatProps = {
  threadId: string;
  className?: string;
  emptyHint?: string;
};

export default function Chat({ threadId, className, emptyHint }: Readonly<ChatProps>) {
  const [input, setInput] = useState("");
  const inputId = useId();
  const logRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, isLoading, error, stop } = useChat({
    connection: fetchServerSentEvents("/api/chat"),
    threadId,
  });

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
          Could not get a reply right now. Please try again.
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
          sendMessage(trimmed);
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
