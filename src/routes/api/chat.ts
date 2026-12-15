import { chat, chatParamsFromRequest, toServerSentEventsResponse } from "@tanstack/ai";
import { openRouterText } from "@tanstack/ai-openrouter";
import { createFileRoute } from "@tanstack/react-router";
import { getAccountAccess } from "#vgclaw/lib/account-access.ts";
import { advisorSystemPrompt, getCurrentTeamToolDef } from "#vgclaw/lib/teams/advisor.ts";
import { battleFormatSchema } from "#vgclaw/lib/teams/format.ts";

const model = "meta/muse-ember-1.1:free" as Parameters<typeof openRouterText>[0];

const jsonError = (status: number, code: string) =>
  new Response(JSON.stringify({ error: code }), {
    status,
    headers: { "content-type": "application/json" },
  });

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Fresh authorization from the database, never from a stale session,
        // before parsing the request body or starting a generation.
        const access = await getAccountAccess(request.headers);

        if (access === null) {
          return jsonError(401, "unauthenticated");
        }

        if (!access.approved) {
          return jsonError(403, "pending");
        }

        const params = await chatParamsFromRequest(request);

        // A valid battleFormat marks this request as team-advisor chat; the
        // format is re-validated here per request (it is client-supplied) and
        // the system prompt is built server-side from the validated value.
        const format = battleFormatSchema.safeParse(params.forwardedProps?.battleFormat);
        const isTeamAdvisor = format.success;

        const stream = chat({
          adapter: openRouterText(model),
          messages: params.messages,
          threadId: params.threadId,
          runId: params.runId,
          ...(isTeamAdvisor
            ? {
                parentRunId: params.parentRunId,
                resume: params.resume,
                systemPrompts: [advisorSystemPrompt(format.data)],
                // Server-declared no-execute tool definition: the model can
                // call it, while execution happens client-side through the
                // matching client tool and the run auto-continues with the
                // result. Client-declared tool payloads are not forwarded.
                tools: [getCurrentTeamToolDef],
              }
            : {}),
        });

        return toServerSentEventsResponse(stream);
      },
    },
  },
});
