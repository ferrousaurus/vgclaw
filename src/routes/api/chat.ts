import { getAccountAccess, type AccountAccess } from "#vgclaw/lib/account-access.ts";
import { stampChatModelMessages } from "#vgclaw/lib/chats/attribution.ts";
import { reconcileChatHistory } from "#vgclaw/lib/chats/history.ts";
import {
  acquireChatStream,
  checkChatRateLimit,
  checkChatSpend,
  LimiterUnavailableError,
  recordChatSpend,
  releaseStreamSlotOnClose,
  reportedCostCents,
} from "#vgclaw/lib/chats/limits.ts";
import { resolveChatModel, type ChatModelResolution } from "#vgclaw/lib/chats/model.ts";
import { getOwnedTeamChat, saveOwnedTeamChat } from "#vgclaw/lib/chats/storage.ts";
import { persistChatStream } from "#vgclaw/lib/chats/stream.ts";
import { getChatModelRows } from "#vgclaw/lib/models/queries.ts";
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

const jsonError = (status: number, code: string, headers?: Record<string, string>) =>
  Response.json(
    { error: code },
    {
      status,
      headers: { "content-type": "application/json", ...headers },
    },
  );

async function releaseLeaseSafely(release: () => Promise<void>): Promise<void> {
  try {
    await release();
  } catch (error) {
    // The delivered response has already settled and the Redis client error
    // listener logs the outage; do not replace the response with this error.
    if (!(error instanceof LimiterUnavailableError)) {
      throw error;
    }
  }
}

type LoadedChatRequest = {
  params: Awaited<ReturnType<typeof chatParamsFromRequest>>;
  advisor: ReturnType<typeof parseAdvisorContext>;
  teamChat: z.infer<typeof teamChatSchema> | undefined;
  storedChat: Awaited<ReturnType<typeof getOwnedTeamChat>>;
};

type PreparedChatMessages = {
  messages: ReturnType<typeof modelMessagesToUIMessages>;
  priorIds: ReadonlySet<string>;
  model: Extract<ChatModelResolution, { status: "ok" }>["model"];
  savedChat: Awaited<ReturnType<typeof saveOwnedTeamChat>>;
};

/** Fresh authorization from the database, never from a stale session,
 * before parsing the request body or starting a generation. */
async function authorizeChatRequest(request: Request): Promise<AccountAccess | Response> {
  const access = await getAccountAccess(request.headers);

  if (access === null) {
    return jsonError(401, "unauthenticated");
  }

  if (!access.approved) {
    return jsonError(403, "pending");
  }

  return access;
}

/** Parses the request body, validates the advisor snapshot, and proves
 * ownership of the referenced team chat. Editor state is untrusted input,
 * not a database team identifier or an authorization grant. Tools only
 * analyze this request's snapshot. */
async function loadChatRequest(
  request: Request,
  access: AccountAccess,
): Promise<LoadedChatRequest | Response> {
  let params;
  try {
    params = await chatParamsFromRequest(request);
  } catch {
    return jsonError(400, "invalid_chat_request");
  }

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

  return { params, advisor, teamChat, storedChat };
}

/** Reconciles the incoming history against the stored chat, resolves the
 * model from the caller's catalog rows, and saves the initial snapshot under
 * revision CAS before any generation starts. */
async function prepareChatMessages(
  loaded: LoadedChatRequest,
  access: AccountAccess,
): Promise<PreparedChatMessages | Response> {
  const { params, teamChat, storedChat } = loaded;

  const incomingMessages = modelMessagesToUIMessages(
    convertMessagesToModelMessages(params.messages),
  );
  const messages = storedChat
    ? reconcileChatHistory(storedChat.messages, incomingMessages, getCurrentTeamToolDef.name)
    : incomingMessages;
  if (messages === null) {
    return jsonError(409, "chat_changed_reload_required");
  }

  // Attribution stamps only messages created after this point, so a
  // historical message is never restamped with the current run's model.
  const priorIds = new Set(messages.map((message) => message.id));

  const modelRows = await getChatModelRows(access.id);
  const modelResult = resolveChatModel(modelRows, ENV.OPENROUTER_DEFAULT_MODEL);
  if (modelResult.status !== "ok") {
    return jsonError(400, modelResult.status);
  }

  const savedChat =
    teamChat && storedChat
      ? await saveOwnedTeamChat(
          access.id,
          teamChat.teamId,
          teamChat.chatId,
          stampChatModelMessages(messages, priorIds, modelResult.model),
          storedChat.revision,
        )
      : null;
  if (teamChat && savedChat === null) {
    return jsonError(409, "chat_changed_reload_required");
  }

  return { messages, priorIds, model: modelResult.model, savedChat };
}

/** Builds the generation, persists every changed transcript before its chunk
 * is delivered under revision CAS, and hands the stream lease to the close
 * handler. */
function buildChatStream(
  loaded: LoadedChatRequest,
  prepared: PreparedChatMessages,
  access: AccountAccess,
  release: () => Promise<void>,
) {
  const { params, advisor, teamChat } = loaded;
  const { messages, priorIds, model, savedChat } = prepared;

  const stream = chat({
    adapter: openRouterText(model),
    messages: teamChat ? messages : params.messages,
    threadId: params.threadId,
    runId: params.runId,
    middleware: [
      {
        name: "chat-spend-accounting",
        onUsage: async (_ctx, usage) => {
          try {
            await recordChatSpend(access.id, reportedCostCents(usage));
          } catch (error) {
            // The reply is already streaming; a Redis failure while
            // recording spend must not break its delivery.
            if (!(error instanceof LimiterUnavailableError)) {
              throw error;
            }
          }
        },
      },
    ],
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
          stampChatModelMessages(nextMessages, priorIds, model),
          revision,
        );
        if (saved === null) {
          throw new Error("This chat changed or is no longer available. Reopen it to continue.");
        }
        ({ revision } = saved);
      })
    : stream;

  return releaseStreamSlotOnClose(persistedStream, () => releaseLeaseSafely(release));
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const access = await authorizeChatRequest(request);
        if (access instanceof Response) {
          return access;
        }

        let releaseStreamSlot: (() => Promise<void>) | null = null;
        let streamOwnsLease = false;

        try {
          const rate = await checkChatRateLimit(access.id, access.chatCaps.ratePerMinute);
          if (!rate.allowed) {
            return jsonError(429, "rate_limited", {
              "Retry-After": String(rate.retryAfterSeconds),
            });
          }

          const concurrency = await acquireChatStream(
            access.id,
            access.chatCaps.maxConcurrentStreams,
          );
          if (!concurrency.allowed) {
            return jsonError(429, "concurrent_stream_cap");
          }
          const { release } = concurrency.lease;
          releaseStreamSlot = release;

          const budget = await checkChatSpend(access.id, access.chatCaps.dailySpendCapCents);
          if (!budget.allowed) {
            return jsonError(429, "daily_spend_cap", {
              "Retry-After": String(budget.retryAfterSeconds),
            });
          }

          const loaded = await loadChatRequest(request, access);
          if (loaded instanceof Response) {
            return loaded;
          }

          const prepared = await prepareChatMessages(loaded, access);
          if (prepared instanceof Response) {
            return prepared;
          }

          const stream = buildChatStream(loaded, prepared, access, release);
          streamOwnsLease = true;
          return toServerSentEventsResponse(stream);
        } catch (error) {
          if (error instanceof LimiterUnavailableError) {
            return jsonError(503, "limiter_unavailable");
          }
          throw error;
        } finally {
          if (!streamOwnsLease && releaseStreamSlot !== null) {
            await releaseLeaseSafely(releaseStreamSlot);
          }
        }
      },
    },
  },
});
