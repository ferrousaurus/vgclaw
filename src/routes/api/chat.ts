import { chat, chatParamsFromRequest, toServerSentEventsResponse } from "@tanstack/ai";
import { openRouterText } from "@tanstack/ai-openrouter";
import { createFileRoute } from "@tanstack/react-router";

const model = "meta/muse-ember-1.1:free" as Parameters<typeof openRouterText>[0]

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages, threadId, runId } = await chatParamsFromRequest(request);

        const stream = chat({
          adapter: openRouterText(model),
          messages,
          threadId,
          runId,
        });

        return toServerSentEventsResponse(stream);
      },
    },
  },
});
