import type {
  PartySlotClasses,
  PartySlotDisplay,
} from "#vgclaw/components/teams/party-slot-helpers.ts";
import { maxStatPoints } from "#vgclaw/lib/teams/roster.ts";

export default function SlotStatsBar({
  display,
  pointsUsed,
  skillsExpanded,
  skillsPanelId,
  onToggle,
  classes,
}: Readonly<{
  display: PartySlotDisplay;
  pointsUsed: number;
  skillsExpanded: boolean;
  skillsPanelId: string;
  onToggle: () => void;
  classes: PartySlotClasses;
}>) {
  return (
    <button
      type="button"
      aria-expanded={skillsExpanded}
      aria-controls={skillsPanelId}
      aria-label={`Toggle ${display.displayName} nature and stat points (${pointsUsed}/${maxStatPoints} points allocated)`}
      className={classes.slotStatsBar}
      onClick={onToggle}
    >
      {display.statSegments.map((segment) => {
        let modifierClass = "";
        if (segment.modifier === "+") {
          modifierClass = classes.slotStatPlus;
        } else if (segment.modifier === "−") {
          modifierClass = classes.slotStatMinus;
        }

        return (
          <span key={segment.key} className={`${classes.slotStatSegment} ${modifierClass}`}>
            {segment.text}
          </span>
        );
      })}
    </button>
  );
}
