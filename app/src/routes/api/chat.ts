import { createFileRoute } from "@tanstack/react-router";
import { chat, chatParamsFromRequest, toServerSentEventsResponse } from "@tanstack/ai";
import { openRouterText } from "@tanstack/ai-openrouter";

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages, threadId, runId } = await chatParamsFromRequest(request);

        const stream = chat({
          adapter: openRouterText("meta/muse-ember-1.1:free"),
          messages,
          threadId,
          runId,
        });

        return toServerSentEventsResponse(stream);
      },
    },
  },
});
