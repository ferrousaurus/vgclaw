import Chat from "#vgclaw/components/chat/index.tsx";
import HeldItemSelect from "#vgclaw/components/HeldItemSelect.tsx";
import PokemonAbilitySelect from "#vgclaw/components/PokemonAbilitySelect.tsx";
import PokemonMoveSelect from "#vgclaw/components/PokemonMoveSelect.tsx";
import PokemonSelect from "#vgclaw/components/PokemonSelect.tsx";
import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import common from "#vgclaw/styles/EmeraldCommon.module.css";
import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { battleFormatSchema, type BattleFormat } from "#vgclaw/lib/teams/format.ts";
import { getTeam, saveTeam } from "#vgclaw/lib/teams/server.ts";
import { Box, Button, SegmentedControl, Select, Slider, TextInput } from "@mantine/core";
import { Dex } from "@pkmn/dex";
import { Sprites } from "@pkmn/img";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";

const maxStatPoints = 66;
const stats = [
  ["hp", "HP"],
  ["atk", "Atk"],
  ["def", "Def"],
  ["spa", "SpA"],
  ["spd", "SpD"],
  ["spe", "Spe"],
] as const;

const statLabels = Object.fromEntries(stats);
const natureOptions = Dex.natures.all().map(({ id, name, plus, minus }) => ({
  value: id,
  label:
    plus && minus ? `${name} (+${statLabels[plus]}, −${statLabels[minus]})` : `${name} (neutral)`,
}));

const genderOptions = [
  { value: "M", label: "Male" },
  { value: "F", label: "Female" },
  { value: "N", label: "Genderless" },
];

const appearanceOptions = [
  { value: "standard", label: "Standard" },
  { value: "shiny", label: "Shiny" },
];

const battleFormatOptions: Array<{ value: BattleFormat; label: string }> = [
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

type TeamSnapshot = {
  roster: Roster;
  battleFormat: BattleFormat;
};

function isSameSnapshot(a: TeamSnapshot, b: TeamSnapshot): boolean {
  return a.roster === b.roster && a.battleFormat === b.battleFormat;
}

const selectClassNames = {
  input: classes.selectInput,
  dropdown: classes.selectDropdown,
  option: classes.selectOption,
};

const sliderClassNames = {
  root: classes.sliderRoot,
  track: classes.sliderTrack,
  bar: classes.sliderBar,
  thumb: classes.sliderThumb,
};

function getSlotStatTotal(slot: NonNullable<RosterSlot>) {
  return stats.reduce((sum, [key]) => sum + slot[key], 0);
}

function TeamPage() {
  const data = Route.useLoaderData();

  if (data.status === "unauthenticated") {
    return (
      <div className={`${common.stage} ${common.stageCentered}`}>
        <div className={common.dialogueBox}>
          <span className={common.pokeballSocket} aria-hidden="true" />
          <h1 className={common.dialogueTitle}>PLEASE LOG IN</h1>
          <p className={common.dialogueBody}>
            Sign in from the top bar to view and edit this team.
          </p>
        </div>
      </div>
    );
  }

  if (data.status === "forbidden") {
    return (
      <div className={`${common.stage} ${common.stageCentered}`}>
        <div className={common.dialogueBox}>
          <span className={common.pokeballSocket} aria-hidden="true" />
          <h1 className={common.dialogueTitle}>ACCESS DENIED</h1>
          <p className={common.dialogueBody}>
            This team is not associated with your Trainer account.
          </p>
        </div>
      </div>
    );
  }

  return (
    <TeamEditor
      key={data.team.id}
      teamId={data.team.id}
      initialRoster={data.team.roster}
      initialBattleFormat={data.team.battleFormat}
    />
  );
}

function TeamEditor({
  teamId,
  initialRoster,
  initialBattleFormat,
}: Readonly<{
  teamId: string;
  initialRoster: Roster;
  initialBattleFormat: BattleFormat;
}>) {
  const [roster, setRoster] = useState<Roster>(() => initialRoster);
  const [battleFormat, setBattleFormat] = useState<BattleFormat>(() => initialBattleFormat);
  const [activeIndex, setActiveIndex] = useState(0);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const saveTeamFn = useServerFn(saveTeam);
  const latestSnapshotRef = useRef<TeamSnapshot>({
    roster: initialRoster,
    battleFormat: initialBattleFormat,
  });
  const lastPersistedSnapshotRef = useRef<TeamSnapshot>({
    roster: initialRoster,
    battleFormat: initialBattleFormat,
  });
  const isSavingRef = useRef(false);
  const isMountedRef = useRef(true);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, []);

  async function flushSave() {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (isSavingRef.current) return;
    if (isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)) return;

    isSavingRef.current = true;
    if (isMountedRef.current) {
      setSaveStatus("saving");
      setSaveError(null);
    }

    try {
      while (
        isMountedRef.current &&
        !isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)
      ) {
        const snapshotToSave = latestSnapshotRef.current;
        const result = await saveTeamFn({
          data: {
            teamId,
            roster: snapshotToSave.roster,
            battleFormat: snapshotToSave.battleFormat,
          },
        });

        if (!isMountedRef.current) return;

        if (result.status === "unauthenticated") {
          setSaveStatus("error");
          setSaveError("Please log in to save changes.");
          return;
        }

        if (result.status === "forbidden") {
          setSaveStatus("error");
          setSaveError("This team is not associated with you.");
          return;
        }

        lastPersistedSnapshotRef.current = snapshotToSave;
      }

      if (isMountedRef.current) {
        setSaveStatus("saved");
        setSaveError(null);
      }
    } catch (error) {
      if (isMountedRef.current) {
        setSaveStatus("error");
        setSaveError(error instanceof Error ? error.message : "Failed to save team.");
      }
    } finally {
      isSavingRef.current = false;
    }
  }

  const flushSaveRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    flushSaveRef.current = flushSave;
  });

  useEffect(() => {
    const nextSnapshot: TeamSnapshot = { roster, battleFormat };
    latestSnapshotRef.current = nextSnapshot;

    if (isSameSnapshot(nextSnapshot, lastPersistedSnapshotRef.current)) {
      if (!isSavingRef.current) {
        setSaveStatus((status) => (status === "saving" || status === "error" ? "idle" : status));
        setSaveError(null);
      }
      return;
    }

    setSaveStatus("saving");
    setSaveError(null);

    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void flushSaveRef.current();
    }, 500);

    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [roster, battleFormat]);

  const selected = roster[activeIndex];

  function updateActiveSlot(update: (slot: NonNullable<RosterSlot>) => NonNullable<RosterSlot>) {
    setRoster((current) => {
      const slot = current[activeIndex];
      if (!slot) return current;

      const next: Roster = [...current];
      next[activeIndex] = update(slot);
      return next;
    });
  }

  const populatedCount = roster.filter((slot) => slot !== null).length;
  const selectedPointsUsed = selected ? getSlotStatTotal(selected) : 0;
  const selectedPointsLeft = maxStatPoints - selectedPointsUsed;
  const selectedMovesCount = selected ? selected.moves.filter((m) => m !== null).length : 0;
  const selectedSpecies = selected ? Dex.species.get(selected.id) : null;
  const selectedSprite = selected ? getSlotSprite(selected, "gen3") : null;

  return (
    <div className={classes.stage}>
      <div className={classes.frame}>
        <header className={classes.topBar}>
          <h1 className={classes.topBarTitle}>
            <span className={classes.topBarEmblem} aria-hidden="true" />
            <span>POKéMON PARTY &amp; SUMMARY</span>
          </h1>
          <div className={classes.topBarMeta}>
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
                  setBattleFormat(parsed.data);
                }
              }}
            />
            <span className={classes.metaBadge}>PARTY {populatedCount}/6</span>
            <span className={`${classes.metaBadge} ${classes.metaBadgeHighlight}`}>
              {activeIndex === 0 ? "SLOT 1 · LEAD" : `SLOT ${activeIndex + 1}`}
            </span>
            {saveStatus === "saving" && (
              <span className={classes.metaBadge} role="status" aria-live="polite">
                Saving...
              </span>
            )}
            {saveStatus === "saved" && (
              <span className={classes.metaBadge} role="status" aria-live="polite">
                Saved
              </span>
            )}
            {saveStatus === "error" && (
              <>
                <span className={classes.metaBadge} role="alert">
                  {saveError ? `Save failed: ${saveError}` : "Save failed"}
                </span>
                <Button
                  type="button"
                  size="compact-xs"
                  color="red"
                  onClick={() => {
                    void flushSave();
                  }}
                >
                  Retry
                </Button>
              </>
            )}
          </div>
        </header>

        <div className={classes.workspace}>
          <section className={classes.partyRail} aria-label="Party slots">
            <div className={classes.partyRailHeader}>
              <h2 className={classes.partyRailHeading}>PARTY POKéMON</h2>
              <span>{populatedCount}/6</span>
            </div>

            <div className={classes.partyList}>
              {roster.map((slot, index) => {
                const isDefined = index === activeIndex;
                const isLead = index === 0;
                const isEmpty = slot === null;
                const slotShapeClass = isLead ? classes.partySlotLead : classes.partySlotCompact;
                const stateClass = isEmpty
                  ? isDefined
                    ? classes.partySlotEmptyActive
                    : classes.partySlotEmpty
                  : isDefined
                    ? classes.partySlotPopulatedActive
                    : classes.partySlotPopulated;

                const sprite = slot ? getSlotSprite(slot, isDefined ? "gen5ani" : "gen5") : null;
                const slotPoints = slot ? getSlotStatTotal(slot) : 0;
                const slotMoves = slot ? slot.moves.filter((m) => m !== null).length : 0;

                return (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={isDefined}
                    className={`${classes.partySlot} ${slotShapeClass} ${stateClass}`}
                    onClick={() => setActiveIndex(index)}
                  >
                    <span className={classes.slotCursor} aria-hidden="true">
                      {isDefined ? "▶" : ""}
                    </span>
                    <span className={classes.slotSpriteBox} aria-hidden="true">
                      {sprite ? (
                        <img
                          src={sprite.url}
                          width={sprite.w}
                          height={sprite.h}
                          alt=""
                          className={classes.slotSprite}
                        />
                      ) : (
                        <span className={classes.pokeballSocket} />
                      )}
                    </span>
                    <span className={classes.slotBody}>
                      <span className={classes.slotTopRow}>
                        <span className={`${classes.slotTag} ${isLead ? classes.slotTagLead : ""}`}>
                          {isLead ? "LEAD" : `SLOT ${index + 1}`}
                        </span>
                        {slot && (
                          <span className={classes.slotTag}>
                            PTS {slotPoints}/{maxStatPoints}
                          </span>
                        )}
                      </span>
                      <span className={classes.slotName}>
                        {slot
                          ? slot.nickname.trim() || Dex.species.get(slot.id).name
                          : "EMPTY SLOT"}
                      </span>
                      {slot && (
                        <span className={classes.slotSubRow}>
                          <span>MOVES {slotMoves}/4</span>
                          <span>{slot.item ? "ITEM" : "NO ITEM"}</span>
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className={classes.summaryPane} aria-label="Pokémon summary editor">
            <div className={classes.sectionPanel}>
              <div className={`${classes.sectionHeader} ${classes.sectionHeaderInfo}`}>
                <h2 className={classes.sectionHeading}>POKéMON INFO</h2>
                <span className={classes.sectionHeaderMeta}>
                  {activeIndex === 0 ? "LEAD SLOT" : `SLOT ${activeIndex + 1}`}
                </span>
              </div>
              <div className={classes.sectionBody}>
                <div className={classes.dossierRow}>
                  <div className={classes.portraitFrame}>
                    {selected && selectedSpecies && selectedSprite ? (
                      <img
                        src={selectedSprite.url}
                        width={selectedSprite.w}
                        height={selectedSprite.h}
                        alt={`${selected.shiny ? "Shiny " : ""}${selectedSpecies.name}`}
                        className={classes.portraitSprite}
                      />
                    ) : (
                      <span className={classes.pokeballSocket} aria-hidden="true" />
                    )}
                  </div>

                  <div className={classes.dossierControls}>
                    <label htmlFor="pokemon-species-select" className={classes.fieldLabel}>
                      SPECIES
                    </label>
                    <PokemonSelect
                      id="pokemon-species-select"
                      placeholder="Choose a Pokémon..."
                      classNames={selectClassNames}
                      value={selected?.id ?? null}
                      excludedSpecies={getOtherSpecies(roster, activeIndex)}
                      searchable
                      clearable
                      allowDeselect={false}
                      onChange={(id) => {
                        setRoster((current) => {
                          if (current[activeIndex]?.id === id) return current;
                          if (
                            id !== null &&
                            getOtherSpecies(current, activeIndex).includes(
                              Dex.species.get(id).baseSpecies,
                            )
                          ) {
                            return current;
                          }

                          const next: Roster = [...current];
                          next[activeIndex] = id === null ? null : createRosterSlot(id);
                          return next;
                        });
                      }}
                    />
                  </div>
                </div>

                {selected && selectedSpecies ? (
                  <Box className={classes.gearGrid} mt="sm">
                    <div className={classes.fieldGroup}>
                      <label htmlFor="pokemon-nickname" className={classes.fieldLabel}>
                        NICKNAME
                      </label>
                      <TextInput
                        id="pokemon-nickname"
                        classNames={{ input: classes.selectInput }}
                        placeholder={selectedSpecies.name}
                        maxLength={12}
                        value={selected.nickname}
                        onChange={(event) => {
                          const nickname = event.currentTarget.value;
                          updateActiveSlot((slot) => ({ ...slot, nickname }));
                        }}
                      />
                    </div>
                    <div className={classes.fieldGroup}>
                      <label htmlFor="pokemon-nature-select" className={classes.fieldLabel}>
                        NATURE
                      </label>
                      <Select
                        id="pokemon-nature-select"
                        classNames={selectClassNames}
                        data={natureOptions}
                        value={selected.nature}
                        searchable
                        allowDeselect={false}
                        onChange={(nature) => {
                          if (nature !== null) updateActiveSlot((slot) => ({ ...slot, nature }));
                        }}
                      />
                    </div>
                    <div className={classes.fieldGroup}>
                      <label htmlFor="pokemon-gender-select" className={classes.fieldLabel}>
                        GENDER
                      </label>
                      <Select
                        id="pokemon-gender-select"
                        classNames={selectClassNames}
                        placeholder="Unspecified"
                        data={genderOptions.filter(({ value }) =>
                          selectedSpecies.gender ? value === selectedSpecies.gender : value !== "N",
                        )}
                        value={selected.gender}
                        disabled={Boolean(selectedSpecies.gender)}
                        clearable={!selectedSpecies.gender}
                        onChange={(gender) => {
                          if (gender === null || gender === "M" || gender === "F") {
                            updateActiveSlot((slot) => ({ ...slot, gender }));
                          }
                        }}
                      />
                    </div>
                    <div className={classes.fieldGroup}>
                      <label htmlFor="pokemon-appearance-select" className={classes.fieldLabel}>
                        APPEARANCE
                      </label>
                      <Select
                        id="pokemon-appearance-select"
                        classNames={selectClassNames}
                        data={appearanceOptions}
                        value={selected.shiny ? "shiny" : "standard"}
                        allowDeselect={false}
                        onChange={(appearance) => {
                          updateActiveSlot((slot) => ({
                            ...slot,
                            shiny: appearance === "shiny",
                          }));
                        }}
                      />
                    </div>
                  </Box>
                ) : (
                  <div className={classes.emptyNotice}>
                    <div className={classes.emptyNoticeTitle}>NO POKéMON IN THIS SLOT</div>
                    <div className={classes.emptyNoticeText}>
                      Select a species above to build this Pokémon’s battle set.
                    </div>
                  </div>
                )}
              </div>
            </div>

            {selected && (
              <>
                <div className={classes.sectionPanel}>
                  <div className={`${classes.sectionHeader} ${classes.sectionHeaderGear}`}>
                    <h2 className={classes.sectionHeading}>ABILITY &amp; HELD ITEM</h2>
                    <span className={classes.sectionHeaderMeta}>
                      {selectedSpecies?.name.toUpperCase()}
                    </span>
                  </div>
                  <div className={classes.sectionBody}>
                    <div className={classes.gearGrid}>
                      <div className={classes.fieldGroup}>
                        <label htmlFor="pokemon-ability-select" className={classes.fieldLabel}>
                          ABILITY
                        </label>
                        <PokemonAbilitySelect
                          id="pokemon-ability-select"
                          placeholder="Select ability..."
                          classNames={selectClassNames}
                          pokemon={selected.id}
                          value={selected.ability?.id ?? null}
                          clearable
                          onChange={(id) => {
                            updateActiveSlot((slot) => ({
                              ...slot,
                              ability: id === null ? null : { id },
                            }));
                          }}
                        />
                      </div>

                      <div className={classes.fieldGroup}>
                        <label htmlFor="held-item-select" className={classes.fieldLabel}>
                          HELD ITEM
                        </label>
                        <HeldItemSelect
                          id="held-item-select"
                          placeholder="Select held item..."
                          classNames={selectClassNames}
                          value={selected.item?.id ?? null}
                          searchable
                          clearable
                          onChange={(id) => {
                            updateActiveSlot((slot) => ({
                              ...slot,
                              item: id === null ? null : { id },
                            }));
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className={classes.sectionPanel}>
                  <div className={`${classes.sectionHeader} ${classes.sectionHeaderMoves}`}>
                    <h2 className={classes.sectionHeading}>BATTLE MOVES</h2>
                    <span className={classes.sectionHeaderMeta}>{selectedMovesCount}/4</span>
                  </div>
                  <div className={classes.sectionBody}>
                    <div className={classes.movesGrid}>
                      {selected.moves.map((move, i) => (
                        <div key={i} className={classes.moveSlotBox}>
                          <label htmlFor={`move-slot-${i}`} className={classes.fieldLabel}>
                            MOVE {i + 1}
                          </label>
                          <PokemonMoveSelect
                            id={`move-slot-${i}`}
                            placeholder="Select move..."
                            classNames={selectClassNames}
                            pokemon={selected.id}
                            value={move?.id ?? null}
                            excludedMoveIds={getOtherMoveIds(selected.moves, i)}
                            searchable
                            clearable
                            onChange={(id) => {
                              updateActiveSlot((slot) => {
                                if (id !== null && getOtherMoveIds(slot.moves, i).includes(id)) {
                                  return slot;
                                }
                                const moves: typeof slot.moves = [...slot.moves];
                                moves[i] = id === null ? null : { id };
                                return { ...slot, moves };
                              });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={classes.sectionPanel}>
                  <div className={`${classes.sectionHeader} ${classes.sectionHeaderSkills}`}>
                    <h2 className={classes.sectionHeading}>POKéMON SKILLS</h2>
                    <span className={classes.sectionHeaderMeta}>
                      PTS {selectedPointsUsed}/{maxStatPoints}
                    </span>
                  </div>
                  <div className={classes.sectionBody}>
                    <div className={classes.pointsMeterWrap}>
                      <div className={classes.pointsMeterTop}>
                        <span>STAT POINTS ALLOCATED</span>
                        <span>
                          {selectedPointsUsed} / {maxStatPoints} ({selectedPointsLeft} LEFT)
                        </span>
                      </div>
                      <div className={classes.pointsTrack}>
                        <div
                          className={`${classes.pointsFill} ${
                            selectedPointsLeft === 0 ? classes.pointsFillFull : ""
                          }`}
                          style={{
                            width: `${Math.min(100, (selectedPointsUsed / maxStatPoints) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className={classes.statsList}>
                      {stats.map(([stat, label]) => (
                        <div key={stat} className={classes.statRow}>
                          <div className={classes.statLabel}>{label}</div>
                          <Slider
                            classNames={sliderClassNames}
                            thumbLabel={label}
                            value={selected[stat]}
                            max={32}
                            onChange={(value) => {
                              updateActiveSlot((slot) => {
                                const remaining = maxStatPoints - getSlotStatTotal(slot);
                                const nextValue = Math.min(value, slot[stat] + remaining);
                                return { ...slot, [stat]: nextValue };
                              });
                            }}
                          />
                          <div className={classes.statValue}>{selected[stat]}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>

        <footer className={classes.messageBox} role="status" aria-live="polite">
          {selected
            ? `Editing ${selectedSpecies?.name} in Slot ${activeIndex + 1}${activeIndex === 0 ? " (LEAD)" : ""}. ${selectedPointsLeft} stat points remaining.`
            : `Choose a POKéMON to place in Slot ${activeIndex + 1}${activeIndex === 0 ? " (LEAD)" : ""}.`}
        </footer>
      </div>

      <aside className={`${classes.frame} ${classes.chatFrame}`} aria-label="Team AI Advisor">
        <header className={classes.topBar}>
          <h2 className={classes.topBarTitle}>
            <span className={classes.topBarEmblem} aria-hidden="true" />
            <span>AI ADVISOR</span>
          </h2>
        </header>

        <Chat
          key={teamId}
          threadId={`team-${teamId}`}
          className={classes.chatBody}
          teamAdvisor={{ roster, battleFormat }}
          emptyHint="Ask for a team review, a slot candidate, or a moveset comparison. The Advisor can check your current party, including unsaved edits, and preview changes without editing your team. Reference-data checks do not guarantee current regulation legality."
        />
      </aside>
    </div>
  );
}

export const Route = createFileRoute("/teams/$teamId")({
  loader: ({ params }) => getTeam({ data: { teamId: params.teamId } }),
  component: TeamPage,
});

function getOtherSpecies(roster: Roster, activeIndex: number) {
  return roster.flatMap((slot, index) =>
    slot && index !== activeIndex ? [Dex.species.get(slot.id).baseSpecies] : [],
  );
}

function getOtherMoveIds(moves: NonNullable<RosterSlot>["moves"], moveIndex: number) {
  return moves.flatMap((move, index) => (move && index !== moveIndex ? [move.id] : []));
}

function createRosterSlot(id: string): NonNullable<RosterSlot> {
  return {
    id,
    ability: null,
    moves: [null, null, null, null],
    item: null,
    nature: "hardy",
    nickname: "",
    gender: Dex.species.get(id).gender ?? null,
    shiny: false,
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
  };
}

function getSlotSprite(slot: NonNullable<RosterSlot>, gen: "gen3" | "gen5" | "gen5ani") {
  return Sprites.getPokemon(slot.id, { gen, shiny: slot.shiny, gender: slot.gender ?? undefined });
}
