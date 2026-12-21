import { getAccountAccess } from "#vgclaw/lib/account-access.ts";
import { reconcileChatHistory } from "#vgclaw/lib/chats/history.ts";
import { createChatModelResolver } from "#vgclaw/lib/chats/model.ts";
import { getOwnedTeamChat, saveOwnedTeamChat } from "#vgclaw/lib/chats/storage.ts";
import { persistChatStream } from "#vgclaw/lib/chats/stream.ts";
import { parseAdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import { createAdvisorServerTools } from "#vgclaw/lib/teams/advisor-tools/index.ts";
import { advisorSystemPrompt, getCurrentTeamToolDef } from "#vgclaw/lib/teams/advisor.ts";
import {
  chat,
  chatParamsFromRequest,
  convertMessagesToModelMessages,
  modelMessagesToUIMessages,
  toServerSentEventsResponse,
} from "@tanstack/ai";
import { openRouterText } from "@tanstack/ai-openrouter";
import { createFileRoute } from "@tanstack/react-router";
import { ENV } from "varlock/env";
import { z } from "zod";

const teamChatSchema = z.object({ teamId: z.uuid(), chatId: z.uuid() });

const APPROVED_CHAT_MODELS: readonly string[] = [ENV.OPENROUTER_DEFAULT_MODEL];
const resolveChatModel = createChatModelResolver(
  APPROVED_CHAT_MODELS,
  ENV.OPENROUTER_DEFAULT_MODEL,
);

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

        let params;
        try {
          params = await chatParamsFromRequest(request);
        } catch {
          return jsonError(400, "invalid_chat_request");
        }

        // Editor state is untrusted input, not a database team identifier or
        // an authorization grant. Tools only analyze this request's snapshot.
        const advisor = parseAdvisorContext(params.forwardedProps);
        if (advisor.status === "invalid") {
          return jsonError(400, "invalid_advisor_context");
        }

        const chatReference = params.forwardedProps?.teamChat;
        const parsedChat = teamChatSchema.safeParse(chatReference);
        if (chatReference !== undefined && !parsedChat.success) {
          return jsonError(400, "invalid_team_chat");
        }

        const teamChat = parsedChat.success ? parsedChat.data : undefined;
        const storedChat = teamChat
          ? await getOwnedTeamChat(access.id, teamChat.teamId, teamChat.chatId)
          : null;
        if (teamChat && (storedChat === null || params.threadId !== teamChat.chatId)) {
          return jsonError(403, "forbidden");
        }

        const incomingMessages = modelMessagesToUIMessages(
          convertMessagesToModelMessages(params.messages),
        );
        const messages = storedChat
          ? reconcileChatHistory(storedChat.messages, incomingMessages, getCurrentTeamToolDef.name)
          : incomingMessages;
        if (messages === null) {
          return jsonError(409, "chat_changed_reload_required");
        }

        const modelResult = resolveChatModel(request.headers.get("X-Model"));
        if (!modelResult.ok) {
          return modelResult.response;
        }
        const model = modelResult.model;

        const savedChat =
          teamChat && storedChat
            ? await saveOwnedTeamChat(
                access.id,
                teamChat.teamId,
                teamChat.chatId,
                messages,
                storedChat.revision,
              )
            : null;
        if (teamChat && savedChat === null) {
          return jsonError(409, "chat_changed_reload_required");
        }

        const stream = chat({
          adapter: openRouterText(model),
          messages: teamChat ? messages : params.messages,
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

        let revision = savedChat?.revision ?? 0;
        const persistedStream = teamChat
          ? persistChatStream(stream, messages, async (nextMessages) => {
              const saved = await saveOwnedTeamChat(
                access.id,
                teamChat.teamId,
                teamChat.chatId,
                nextMessages,
                revision,
              );
              if (saved === null) {
                throw new Error(
                  "This chat changed or is no longer available. Reopen it to continue.",
                );
              }
              revision = saved.revision;
            })
          : stream;

        return toServerSentEventsResponse(persistedStream);
      },
    },
  },
});
