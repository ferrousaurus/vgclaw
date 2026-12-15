import { getAccountAccess } from "#vgclaw/lib/account-access.ts";
import { parseAdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import { advisorSystemPrompt, getCurrentTeamToolDef } from "#vgclaw/lib/teams/advisor.ts";
import { chat, chatParamsFromRequest, toServerSentEventsResponse } from "@tanstack/ai";
import { openRouterText } from "@tanstack/ai-openrouter";
import { createFileRoute } from "@tanstack/react-router";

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

        // Editor state is untrusted input, not a database team identifier or
        // an authorization grant. Tools only analyze this request's snapshot.
        const advisor = parseAdvisorContext(params.forwardedProps);
        if (advisor.status === "invalid") {
          return jsonError(400, "invalid_advisor_context");
        }

        const model = (request.headers.get("X-Model") ?? "meta/muse-ember-1.1:free") as Parameters<typeof openRouterText>[0];

        const stream = chat({
          adapter: openRouterText(model),
          messages: params.messages,
          threadId: params.threadId,
          runId: params.runId,
          ...(advisor.status === "advisor"
            ? {
                parentRunId: params.parentRunId,
                resume: params.resume,
                systemPrompts: [advisorSystemPrompt(advisor.context.battleFormat)],
                // Only this roster reader executes in the browser. Data and
                // analysis tools execute on the server against validated input.
                tools: [getCurrentTeamToolDef, ...createAdvisorServerTools(advisor.context)],
              }
            : {}),
        });

        return toServerSentEventsResponse(stream);
      },
    },
  },
});
