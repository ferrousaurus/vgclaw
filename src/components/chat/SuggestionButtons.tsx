import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import {
  evaluateSuggestion,
  type SuggestionGroup,
  type SuggestionState,
  type TeamSuggestionControls,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import { buildAskAgainPrompt } from "#vgclaw/components/chat/suggestion-button-values.ts";
import { Fragment, useId } from "react";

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
  onAskAgain?: (prompt: string) => void;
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
  onAskAgain,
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
          <Fragment key={optionIndex}>
            <button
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
            {state === "stale" && (
              <button
                type="button"
                className={classes.suggestionAskAgain}
                aria-label={`Ask again: re-suggest ${option.label} for Slot ${group.slot}`}
                onClick={() => onAskAgain?.(buildAskAgainPrompt(group, optionIndex))}
              >
                Ask again
              </button>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
