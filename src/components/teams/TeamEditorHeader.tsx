import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { battleFormatSchema, type BattleFormat } from "#vgclaw/lib/teams/format.ts";
import { maxTeamNameLength } from "#vgclaw/lib/teams/name.ts";
import { Button, SegmentedControl, TextInput, VisuallyHidden } from "@mantine/core";

const battleFormatOptions: { value: BattleFormat; label: string }[] = [
  { value: "doubles", label: "4v4 Doubles" },
  { value: "singles", label: "6v6 Singles" },
];

const segmentedClassNames = {
  root: classes.formatRoot,
  indicator: classes.formatIndicator,
  control: classes.formatControl,
  label: classes.formatLabel,
  input: classes.formatInput,
};

export default function TeamEditorHeader({
  name,
  onNameChange,
  description,
  onOpenNotes,
  battleFormat,
  onBattleFormatChange,
  saveStatus,
  saveError,
  onRetrySave,
}: Readonly<{
  name: string;
  onNameChange: (name: string) => void;
  description: string;
  onOpenNotes: () => void;
  battleFormat: BattleFormat;
  onBattleFormatChange: (battleFormat: BattleFormat) => void;
  saveStatus: "idle" | "saving" | "saved" | "error";
  saveError: string | null;
  onRetrySave: () => void;
}>) {
  return (
    <header className={classes.topBar}>
      <div className={classes.topBarPrimaryRow}>
        <div className={`${classes.topBarTitle} ${classes.teamNameTitle}`}>
          <span className={classes.topBarEmblem} aria-hidden="true" />
          <VisuallyHidden component="h1">{name || "Team editor"}</VisuallyHidden>
          <TextInput
            aria-label="Team name"
            placeholder="Team name"
            maxLength={maxTeamNameLength}
            size="xs"
            value={name}
            classNames={{ root: classes.teamNameInputRoot, input: classes.teamNameInput }}
            onChange={(event) => {
              onNameChange(event.currentTarget.value);
            }}
          />
        </div>
      </div>
      <div className={classes.topBarMeta}>
        <Button
          type="button"
          size="compact-xs"
          variant="default"
          className={classes.headerActionButton}
          data-has-notes={description.trim().length > 0 || undefined}
          aria-label="Team notes"
          onClick={onOpenNotes}
        >
          Notes
        </Button>
        <SegmentedControl
          aria-label="Battle format"
          size="xs"
          withItemsBorders={false}
          classNames={segmentedClassNames}
          data={battleFormatOptions}
          value={battleFormat}
          onChange={(value) => {
            const parsed = battleFormatSchema.safeParse(value);
            if (parsed.success) {
              onBattleFormatChange(parsed.data);
            }
          }}
        />
        {saveStatus === "saving" && (
          <span className={classes.metaBadge} role="status" aria-live="polite">
            Saving...
          </span>
        )}
        {saveStatus === "error" && (
          <>
            <span className={classes.metaBadge} role="alert">
              {saveError ? `Save failed: ${saveError}` : "Save failed"}
            </span>
            <Button type="button" size="compact-xs" color="red" onClick={onRetrySave}>
              Retry
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
