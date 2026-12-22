import {
  suggestToolName,
  suggestionGroupSchema,
  type SuggestionGroup,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { UIMessage } from "@tanstack/ai-react";
import { z } from "zod";

type MessagePart = UIMessage["parts"][number];
type ToolCallPart = Extract<MessagePart, { type: "tool-call" }>;
type ToolResultPart = Extract<MessagePart, { type: "tool-result" }>;

const rejectedSuggestionSchema = z.strictObject({
  version: z.literal(1),
  status: z.literal("rejected"),
  message: z.string().trim().min(1),
});

export type ParsedSuggestionOutput =
  | { kind: "ready"; group: SuggestionGroup }
  | { kind: "rejected"; message: string }
  | { kind: "malformed" };

export function parseSuggestionOutput(raw: unknown): ParsedSuggestionOutput {
  let candidate: unknown = raw;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return { kind: "malformed" };
    }
  }

  const rejected = rejectedSuggestionSchema.safeParse(candidate);
  if (rejected.success) {
    return { kind: "rejected", message: rejected.data.message };
  }

  const ready = suggestionGroupSchema.safeParse(candidate);
  if (ready.success) {
    return { kind: "ready", group: ready.data };
  }

  return { kind: "malformed" };
}

export type MessageDisplayItem =
  | { kind: "text"; parts: string[] }
  | { kind: "suggest-pending"; toolCallId: string }
  | { kind: "suggest-error"; toolCallId: string }
  | {
      kind: "suggest-output";
      toolCallId: string;
      parsed: ParsedSuggestionOutput;
      isComplete: boolean;
    };

function extractToolResultRaw(content: ToolResultPart["content"]): unknown {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content.flatMap((part) => (part.type === "text" ? [part.content] : [])).join("\n");
  }
  return content;
}

function buildSuggestItemFromCall(
  part: ToolCallPart,
  resultByCallId: Map<string, ToolResultPart>,
  seenCallIds: Set<string>,
): MessageDisplayItem | null {
  if (seenCallIds.has(part.id)) {
    return null;
  }
  seenCallIds.add(part.id);

  const resultPart = resultByCallId.get(part.id);
  if (part.state === "error" || resultPart?.state === "error") {
    return { kind: "suggest-error", toolCallId: part.id };
  }

  const hasOutput = part.output !== undefined;
  const isComplete = resultPart?.state === "complete" || (part.state === "complete" && hasOutput);
  if (!isComplete) {
    return { kind: "suggest-pending", toolCallId: part.id };
  }

  const raw = hasOutput ? part.output : extractToolResultRaw(resultPart!.content);
  return {
    kind: "suggest-output",
    toolCallId: part.id,
    parsed: parseSuggestionOutput(raw),
    isComplete: true,
  };
}

function buildSuggestItemFromResult(
  part: ToolResultPart,
  suggestCallById: Map<string, ToolCallPart>,
  seenCallIds: Set<string>,
): MessageDisplayItem | null {
  const isSuggestResult = part.name === suggestToolName || suggestCallById.has(part.toolCallId);
  if (!isSuggestResult || seenCallIds.has(part.toolCallId)) {
    return null;
  }
  seenCallIds.add(part.toolCallId);

  if (part.state === "error") {
    return { kind: "suggest-error", toolCallId: part.toolCallId };
  }
  if (part.state !== "complete") {
    return { kind: "suggest-pending", toolCallId: part.toolCallId };
  }

  return {
    kind: "suggest-output",
    toolCallId: part.toolCallId,
    parsed: parseSuggestionOutput(extractToolResultRaw(part.content)),
    isComplete: true,
  };
}

export function buildAskAgainPrompt(group: SuggestionGroup, optionIndex: number): string {
  const option = group.options[optionIndex];
  const label = option === undefined ? "" : option.label;
  return `Re-suggest ${label} for slot ${group.slot}`;
}

export function extractMessageDisplayItems(parts: UIMessage["parts"]): MessageDisplayItem[] {
  const resultByCallId = new Map<string, ToolResultPart>();
  const suggestCallById = new Map<string, ToolCallPart>();

  for (const part of parts) {
    if (part.type === "tool-result") {
      resultByCallId.set(part.toolCallId, part);
    } else if (part.type === "tool-call" && part.name === suggestToolName) {
      suggestCallById.set(part.id, part);
    }
  }

  // Suggestion buttons always render after the advisor's message text, even
  // when the model emitted the tool call before writing its explanation.
  const textItems: Extract<MessageDisplayItem, { kind: "text" }>[] = [];
  const suggestItems: MessageDisplayItem[] = [];
  let lastTextItem: Extract<MessageDisplayItem, { kind: "text" }> | null = null;
  const seenCallIds = new Set<string>();

  for (const part of parts) {
    if (part.type === "text") {
      if (part.content.length === 0) {
        continue;
      }
      if (lastTextItem === null) {
        lastTextItem = { kind: "text", parts: [part.content] };
        textItems.push(lastTextItem);
      } else {
        lastTextItem.parts.push(part.content);
      }
      continue;
    }
    lastTextItem = null;

    if (part.type === "tool-call" && part.name === suggestToolName) {
      const item = buildSuggestItemFromCall(part, resultByCallId, seenCallIds);
      if (item !== null) {
        suggestItems.push(item);
      }
      continue;
    }

    if (part.type === "tool-result") {
      const item = buildSuggestItemFromResult(part, suggestCallById, seenCallIds);
      if (item !== null) {
        suggestItems.push(item);
      }
    }
  }

  return [...textItems, ...suggestItems];
}

export function seedInputAndFocus(
  inputId: string,
  setInput: (value: string) => void,
  prompt: string,
) {
  setInput(prompt);
  document.querySelector<HTMLInputElement>(`[id="${inputId}"]`)?.focus();
}
