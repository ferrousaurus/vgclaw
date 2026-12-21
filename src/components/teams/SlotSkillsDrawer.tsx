import {
  applySlotStatChange,
  editorStats,
  natureOptions,
  type PartySlotClasses,
  type PopulatedRosterSlot,
  type SlotUpdater,
} from "#vgclaw/components/teams/party-slot-helpers.ts";
import { maxStatPoints } from "#vgclaw/lib/teams/roster.ts";
import { Select, Slider } from "@mantine/core";

export default function SlotSkillsDrawer({
  slot,
  displayName,
  pointsUsed,
  pointsLeft,
  skillsPanelId,
  natureSelectId,
  onUpdateSlot,
  classes,
}: Readonly<{
  slot: PopulatedRosterSlot;
  displayName: string;
  pointsUsed: number;
  pointsLeft: number;
  skillsPanelId: string;
  natureSelectId: string;
  onUpdateSlot: SlotUpdater;
  classes: PartySlotClasses;
}>) {
  const selectClassNames = {
    input: classes.cardSelectInput,
    dropdown: classes.selectDropdown,
    option: classes.selectOption,
    section: classes.cardSelectSection,
  };

  const sliderClassNames = {
    root: classes.sliderRoot,
    track: classes.sliderTrack,
    bar: classes.sliderBar,
    thumb: classes.sliderThumb,
  };

  return (
    <div id={skillsPanelId} className={classes.slotSkillsDrawer}>
      <div className={classes.slotSkillsHeader}>
        <div className={classes.fieldGroup}>
          <label htmlFor={natureSelectId} className={classes.slotDrawerLabel}>
            NATURE
          </label>
          <Select
            id={natureSelectId}
            size="xs"
            classNames={selectClassNames}
            data={natureOptions}
            value={slot.nature}
            searchable
            allowDeselect={false}
            onChange={(nature) => {
              if (nature !== null) {
                onUpdateSlot((current) => ({ ...current, nature }));
              }
            }}
          />
        </div>

        <div className={classes.slotPointsSummary}>
          <div className={classes.slotPointsMeta}>
            <span>STAT POINTS</span>
            <span>
              {pointsUsed}/{maxStatPoints} ({pointsLeft} LEFT)
            </span>
          </div>
          <div className={classes.pointsTrack}>
            <div
              className={`${classes.pointsFill} ${pointsLeft === 0 ? classes.pointsFillFull : ""}`}
              style={{
                width: `${Math.min(100, (pointsUsed / maxStatPoints) * 100)}%`,
              }}
            />
          </div>
        </div>
      </div>

      <div className={classes.slotSlidersList}>
        {editorStats.map(([stat, label]) => (
          <div key={stat} className={classes.slotSliderRow}>
            <div className={classes.slotSliderLabel}>{label}</div>
            <Slider
              classNames={sliderClassNames}
              thumbLabel={`${displayName} ${label}`}
              value={slot[stat]}
              max={32}
              onChange={(value) => {
                onUpdateSlot((current) => applySlotStatChange(current, stat, value));
              }}
            />
            <div className={classes.slotSliderValue}>{slot[stat]}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
