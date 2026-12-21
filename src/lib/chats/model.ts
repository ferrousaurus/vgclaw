import type { openRouterText } from "@tanstack/ai-openrouter";
import { z } from "zod";

type ChatModel = Parameters<typeof openRouterText>[0];

export type ChatModelHeaderResult =
  | { ok: true; model: ChatModel }
  | { ok: false; response: Response };

const jsonError = (status: number, code: string) =>
  Response.json(
    { error: code },
    {
      status,
      headers: { "content-type": "application/json" },
    },
  );

export const createChatModelResolver = (approvedModels: Iterable<string>, defaultModel: string) => {
  const allowlist = new Set(approvedModels);
  const modelSchema = z.custom<ChatModel>(
    (value) => typeof value === "string" && allowlist.has(value),
  );

  return (headerValue: string | null): ChatModelHeaderResult => {
    const parsed = modelSchema.safeParse(headerValue ?? defaultModel);
    if (!parsed.success) {
      return { ok: false, response: jsonError(400, "invalid_model") };
    }
    return { ok: true, model: parsed.data };
  };
};
