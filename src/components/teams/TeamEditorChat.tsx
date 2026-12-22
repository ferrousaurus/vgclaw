import TeamChats from "#vgclaw/components/chat/TeamChats.tsx";
import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import type { TeamSuggestionControls } from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";

export default function TeamEditorChat({
  teamId,
  roster,
  battleFormat,
  description,
  saveStatus,
  saveError,
  onApply,
  onRetrySave,
  onDeleteModalOpenChange,
}: Readonly<{
  teamId: string;
  roster: Roster;
  battleFormat: BattleFormat;
  description: string;
  saveStatus: "idle" | "saving" | "saved" | "error";
  saveError: string | null;
  onApply: TeamSuggestionControls["onApply"];
  onRetrySave: () => void;
  onDeleteModalOpenChange?: (open: boolean) => void;
}>) {
  return (
    <TeamChats
      key={teamId}
      teamId={teamId}
      className={classes.chatBody}
      teamAdvisor={{ roster, battleFormat, description }}
      teamSuggestions={{
        onApply,
        saveStatus,
        saveError,
        onRetrySave,
      }}
      onDeleteModalOpenChange={onDeleteModalOpenChange}
      emptyHint="Ask for a team review, a slot candidate, or a moveset comparison. The Advisor can check your current party, including unsaved edits, and offer changes you can apply with a suggestion button. Nothing changes until you choose an option. Reference-data checks do not guarantee current regulation legality."
    />
  );
}
