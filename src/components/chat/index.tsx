import { Box, Stack } from "@mantine/core";
import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";
import { useState } from "react";

export type ChatProps = {
  threadId: string;
};

export default function Chat({ threadId }: Readonly<ChatProps>) {
  const [input, setInput] = useState("");

  const { messages, sendMessage, isLoading, stop } = useChat({
    connection: fetchServerSentEvents("/api/chat"),
    threadId,
  });

  return (
    <>
      <Stack>
        {messages.map((message) => (
          <Box key={message.id}>
            {message.parts.map(
              (part, index) => part.type === "text" && <p key={index}>{part.content}</p>,
            )}
          </Box>
        ))}
      </Stack>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (input.trim() === "") {
            return;
          }
          sendMessage(input);
          setInput("");
        }}
      >
        <input value={input} onChange={(event) => setInput(event.target.value)} />
        {isLoading ? (
          <button type="button" onClick={stop}>
            Stop
          </button>
        ) : (
          <button type="submit">Send</button>
        )}
      </form>
    </>
  );
}
