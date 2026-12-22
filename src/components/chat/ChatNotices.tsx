import classes from "#vgclaw/components/chat/Chat.module.css";
import type { TeamChatRef } from "#vgclaw/components/chat/ChatSession.tsx";
import type { AppliedSuggestionAck } from "#vgclaw/components/chat/SuggestionButtons.tsx";
import type { TeamSuggestionControls } from "#vgclaw/lib/teams/advisor-suggest.ts";

function formatAppliedStatus(
  slot: number,
  saveStatus: TeamSuggestionControls["saveStatus"] | undefined,
): string {
  if (saveStatus === "saving") {
    return `Applied to Slot ${slot} in editor — saving…`;
  }
  if (saveStatus === "error") {
    return `Applied to Slot ${slot} in editor (not saved yet).`;
  }
  return `Applied to Slot ${slot} in editor.`;
}

type ChatNoticesProps = {
  confirmedAppliedAck: AppliedSuggestionAck | null;
  saveStatus: TeamSuggestionControls["saveStatus"] | undefined;
  saveError: string | null | undefined;
  onRetrySave: (() => void) | undefined;
  hasError: boolean;
  teamChat: TeamChatRef | undefined;
};

export function ChatNotices({
  confirmedAppliedAck,
  saveStatus,
  saveError,
  onRetrySave,
  hasError,
  teamChat,
}: Readonly<ChatNoticesProps>) {
  return (
    <>
      {confirmedAppliedAck && (
        <div role="status" aria-live="polite" className={classes.applyStatus}>
          {formatAppliedStatus(confirmedAppliedAck.slot, saveStatus)}
        </div>
      )}

      {saveStatus === "error" && (
        <div role="alert" className={`${classes.error} ${classes.saveErrorRow}`}>
          <span>{saveError ? `Save failed: ${saveError}` : "Could not save team changes."}</span>
          <button type="button" className={classes.retryButton} onClick={onRetrySave}>
            Retry
          </button>
        </div>
      )}

      {hasError && (
        <div role="alert" className={classes.error}>
          {teamChat === undefined
            ? "Could not get a reply right now. Please try again."
            : "Could not get a reply or save this chat. Go Back and reopen it before trying again."}
        </div>
      )}
    </>
  );
}
