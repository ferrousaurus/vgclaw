import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import {
  evaluateSuggestion,
  suggestToolName,
  suggestionGroupSchema,
  type SuggestionGroup,
  type SuggestionState,
  type TeamSuggestionControls,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { UIMessage } from "@tanstack/ai-react";
import { useId } from "react";
import { z } from "zod";

type MessagePart = UIMessage["parts"][number];
type ToolCallPart = Extract<MessagePart, { type: "tool-call" }>;
type ToolResultPart = Extract<MessagePart, { type: "tool-result" }>;

const rejectedSuggestionSchema = z
  .object({
    version: z.literal(1),
    status: z.literal("rejected"),
    message: z.string().trim().min(1),
  })
  .strict();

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

export type SuggestionButtonClasses = Readonly<Record<string, string>>;

export type AppliedSuggestionAck = {
  toolCallId: string;
  optionIndex: number;
  slot: number;
  label: string;
};

export type SuggestionButtonsProps = {
  toolCallId: string;
  group: SuggestionGroup;
  classes: SuggestionButtonClasses;
  teamAdvisor?: AdvisorContext;
  teamSuggestions?: TeamSuggestionControls;
  disabled?: boolean;
  lastApplied?: AppliedSuggestionAck | null;
  onAttemptApply: (group: SuggestionGroup, optionIndex: number) => void;
};

function getStateLabel(
  state: SuggestionState,
  isJustApplied: boolean,
  reason: string | null,
): string | null {
  if (state === "already-matches") {
    return isJustApplied ? "Applied in editor" : "Already matches team";
  }
  if (state === "stale") {
    return reason ?? "Team changed since this suggestion.";
  }
  if (state === "unavailable") {
    return reason ?? "Unavailable (read-only)";
  }
  return null;
}

function getStateClass(state: SuggestionState, classes: SuggestionButtonClasses): string {
  if (state === "already-matches") {
    return classes.suggestionButtonApplied;
  }
  if (state === "stale") {
    return classes.suggestionButtonStale;
  }
  if (state === "unavailable") {
    return classes.suggestionButtonUnavailable;
  }
  return "";
}

export default function SuggestionButtons({
  toolCallId,
  group,
  classes,
  teamAdvisor,
  teamSuggestions,
  disabled = false,
  lastApplied,
  onAttemptApply,
}: Readonly<SuggestionButtonsProps>) {
  const groupId = useId();
  const hasControls = teamSuggestions !== undefined;

  return (
    <div
      role="group"
      aria-labelledby={groupId}
      className={classes.suggestionGroup}
      data-slot={group.slot}
    >
      <span id={groupId} className={classes.srOnly}>
        {`Suggested changes for Slot ${group.slot}`}
      </span>

      {group.options.map((option, optionIndex) => {
        const evaluation = evaluateSuggestion(group, optionIndex, teamAdvisor);
        const state: SuggestionState = hasControls ? evaluation.state : "unavailable";
        const isJustApplied =
          state === "already-matches" &&
          lastApplied?.toolCallId === toolCallId &&
          lastApplied.optionIndex === optionIndex;

        const isActionable = state === "ready" && !disabled;
        const stateLabel = getStateLabel(state, isJustApplied, evaluation.reason);

        const stateClass = getStateClass(state, classes);

        return (
          <button
            key={optionIndex}
            type="button"
            disabled={!isActionable}
            className={`${classes.suggestionButton} ${stateClass}`}
            onClick={() => {
              if (!isActionable) {
                return;
              }
              onAttemptApply(group, optionIndex);
            }}
          >
            <span className={classes.suggestionCursor} aria-hidden="true">
              {state === "already-matches" ? "✓" : "▶"}
            </span>
            <span className={classes.suggestionContent}>
              <span className={classes.suggestionHeaderRow}>
                <span className={classes.suggestionSlotTag}>{`SLOT ${group.slot}`}</span>
                {stateLabel && <span className={classes.suggestionStateTag}>{stateLabel}</span>}
              </span>
              <span className={classes.suggestionLabel}>{option.label}</span>
              {option.changes.length > 0 && (
                <span className={classes.suggestionChanges}>
                  {option.changes.map((change, changeIndex) => (
                    <span key={changeIndex} className={classes.suggestionChangeItem}>
                      {change}
                    </span>
                  ))}
                </span>
              )}
              {option.warnings.length > 0 && (
                <span className={classes.suggestionWarnings}>
                  {option.warnings.map((warning, warningIndex) => (
                    <span key={warningIndex} className={classes.suggestionWarningItem}>
                      {`Warning: ${warning}`}
                    </span>
                  ))}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
