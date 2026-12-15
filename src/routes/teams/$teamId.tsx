import TeamChats from "#vgclaw/components/chat/TeamChats.tsx";
import HeldItemSelect from "#vgclaw/components/HeldItemSelect.tsx";
import PokemonAbilitySelect from "#vgclaw/components/PokemonAbilitySelect.tsx";
import PokemonMoveSelect from "#vgclaw/components/PokemonMoveSelect.tsx";
import PokemonSelect from "#vgclaw/components/PokemonSelect.tsx";
import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import common from "#vgclaw/styles/EmeraldCommon.module.css";
import { maxStatPoints, type Roster, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { getRosterReference, type RosterReferenceKind } from "#vgclaw/lib/teams/identifiers.ts";
import { battleFormatSchema, type BattleFormat } from "#vgclaw/lib/teams/format.ts";
import { getTeam, saveTeam } from "#vgclaw/lib/teams/server.ts";
import { exportRoster, importRoster } from "#vgclaw/lib/teams/showdown.ts";
import {
  Alert,
  Box,
  Button,
  Dialog,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { Dex } from "@pkmn/dex";
import { Sprites } from "@pkmn/img";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useId, useRef, useState } from "react";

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

  if (data.status === "invalid_roster") {
    return (
      <div className={`${common.stage} ${common.stageCentered}`}>
        <div className={common.dialogueBox} role="alert">
          <h1 className={common.dialogueTitle}>TEAM COULD NOT BE LOADED</h1>
          <p className={common.dialogueBody}>{data.message}</p>
          <p className={common.dialogueBody}>Reload this page to try again.</p>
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
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [copyError, setCopyError] = useState<string | null>(null);
  const [advisorOpen, setAdvisorOpen] = useState(false);

  const isMobile = useMediaQuery("(max-width: 1120px)", false);
  const isSmallViewport = useMediaQuery("(max-width: 600px)", false);
  const advisorDialogId = useId();
  const advisorTitleId = useId();
  const advisorFabRef = useRef<HTMLButtonElement | null>(null);
  const advisorCloseRef = useRef<HTMLButtonElement | null>(null);
  const wasAdvisorOpenRef = useRef(false);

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
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (copyResetTimerRef.current !== null) {
        clearTimeout(copyResetTimerRef.current);
        copyResetTimerRef.current = null;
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
  const exportPreview = (() => {
    if (!exportModalOpen || populatedCount === 0) {
      return { text: "", error: null as string | null };
    }
    try {
      return { text: exportRoster(roster), error: null as string | null };
    } catch (error) {
      return {
        text: "",
        error: error instanceof Error ? error.message : "Unable to export team.",
      };
    }
  })();
  const exportText = exportPreview.text;
  const exportError = exportPreview.error;

  function openImportModal() {
    setImportText("");
    setImportError(null);
    setImportModalOpen(true);
  }

  function closeImportModal() {
    setImportModalOpen(false);
    setImportText("");
    setImportError(null);
  }

  function handleImportSubmit() {
    try {
      const nextRoster = importRoster(importText);
      setRoster(nextRoster);
      setActiveIndex(0);
      closeImportModal();
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Unable to import team.");
    }
  }

  function openExportModal() {
    if (copyResetTimerRef.current !== null) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
    setCopyState("idle");
    setCopyError(null);
    setExportModalOpen(true);
  }

  function closeExportModal() {
    if (copyResetTimerRef.current !== null) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
    setCopyState("idle");
    setCopyError(null);
    setExportModalOpen(false);
  }

  async function handleCopyExport() {
    if (copyResetTimerRef.current !== null) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }

    if (!exportText) return;

    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopyState("error");
      setCopyError("Clipboard access is unavailable. Select the text above and copy it manually.");
      exportTextareaRef.current?.focus();
      exportTextareaRef.current?.select();
      return;
    }

    try {
      await navigator.clipboard.writeText(exportText);
      if (!isMountedRef.current) return;
      setCopyState("copied");
      setCopyError(null);
      copyResetTimerRef.current = setTimeout(() => {
        copyResetTimerRef.current = null;
        if (isMountedRef.current) {
          setCopyState("idle");
        }
      }, 2000);
    } catch {
      if (!isMountedRef.current) return;
      setCopyState("error");
      setCopyError("Could not copy to clipboard. Select the text above and copy it manually.");
      exportTextareaRef.current?.focus();
      exportTextareaRef.current?.select();
    }
  }
  useEffect(() => {
    if (!isMobile) {
      wasAdvisorOpenRef.current = false;
      return;
    }

    if (advisorOpen && !wasAdvisorOpenRef.current) {
      wasAdvisorOpenRef.current = true;
      const frameId = requestAnimationFrame(() => {
        advisorCloseRef.current?.focus();
      });
      return () => cancelAnimationFrame(frameId);
    }

    if (!advisorOpen && wasAdvisorOpenRef.current) {
      wasAdvisorOpenRef.current = false;
      advisorFabRef.current?.focus();
    }
  }, [isMobile, advisorOpen]);

  useEffect(() => {
    if (!isMobile || !advisorOpen || importModalOpen || exportModalOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAdvisorOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobile, advisorOpen, importModalOpen, exportModalOpen]);

  const selectedPointsUsed = selected ? getSlotStatTotal(selected) : 0;
  const selectedPointsLeft = maxStatPoints - selectedPointsUsed;
  const selectedMovesCount = selected ? selected.moves.filter((m) => m !== null).length : 0;
  const selectedSpecies = selected ? Dex.species.get(selected.id) : null;
  const selectedSprite = selected ? getSlotSprite(selected, "gen3") : null;
  const unavailableReferences = selected ? getUnavailableReferences(selected) : [];

  const advisorChat = (
    <TeamChats
      key={teamId}
      teamId={teamId}
      className={classes.chatBody}
      teamAdvisor={{ roster, battleFormat }}
      emptyHint="Ask for a team review, a slot candidate, or a moveset comparison. The Advisor can check your current party, including unsaved edits, and preview changes without editing your team. Reference-data checks do not guarantee current regulation legality."
    />
  );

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
            <div className={classes.headerActions}>
              <Button
                type="button"
                size="compact-xs"
                variant="default"
                className={classes.headerActionButton}
                onClick={openImportModal}
              >
                Import
              </Button>
              <Button
                type="button"
                size="compact-xs"
                variant="default"
                className={classes.headerActionButton}
                disabled={populatedCount === 0}
                onClick={openExportModal}
              >
                Export
              </Button>
            </div>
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
            {unavailableReferences.length > 0 && (
              <Alert color="yellow" role="status">
                Reference data is unavailable for: {unavailableReferences.join(", ")}. These saved
                values are retained. Choose replacements to update this Pokémon.
              </Alert>
            )}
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

      {!isMobile && (
        <aside className={`${classes.frame} ${classes.chatFrame}`} aria-label="Team AI Advisor">
          <header className={classes.topBar}>
            <h2 className={classes.topBarTitle}>
              <span className={classes.topBarEmblem} aria-hidden="true" />
              <span>AI ADVISOR</span>
            </h2>
          </header>

          {advisorChat}
        </aside>
      )}

      {isMobile && (
        <>
          <button
            ref={advisorFabRef}
            type="button"
            className={`${classes.advisorFab} ${advisorOpen ? classes.advisorFabOpen : ""}`}
            aria-expanded={advisorOpen}
            aria-controls={advisorDialogId}
            aria-label={advisorOpen ? "Close AI Advisor" : "Open AI Advisor"}
            onClick={() => setAdvisorOpen((open) => !open)}
          >
            <span className={classes.topBarEmblem} aria-hidden="true" />
            <span>AI ADVISOR</span>
          </button>

          <Dialog
            id={advisorDialogId}
            opened={advisorOpen}
            keepMounted
            withCloseButton={false}
            zIndex={195}
            role="dialog"
            aria-modal="false"
            aria-labelledby={advisorTitleId}
            className={classes.advisorDialog}
            transitionProps={{ transition: "pop-bottom-right", duration: 160 }}
            position={
              isSmallViewport
                ? {
                    bottom: "calc(68px + env(safe-area-inset-bottom, 0px))",
                    right: "calc(12px + env(safe-area-inset-right, 0px))",
                  }
                : {
                    bottom: "calc(76px + env(safe-area-inset-bottom, 0px))",
                    right: "calc(16px + env(safe-area-inset-right, 0px))",
                  }
            }
          >
            <header className={classes.topBar}>
              <h2 id={advisorTitleId} className={classes.topBarTitle}>
                <span className={classes.topBarEmblem} aria-hidden="true" />
                <span>AI ADVISOR</span>
              </h2>
              <button
                ref={advisorCloseRef}
                type="button"
                className={classes.advisorCloseButton}
                aria-label="Close AI Advisor"
                onClick={() => setAdvisorOpen(false)}
              >
                ×
              </button>
            </header>

            {advisorChat}
          </Dialog>
        </>
      )}

      <Modal
        opened={importModalOpen}
        onClose={closeImportModal}
        title="IMPORT SHOWDOWN TEAM"
        size="lg"
        centered
      >
        <Stack gap="sm">
          <Alert role="note" className={classes.modalNote}>
            Importing replaces all 6 slots in your current team. Your battle format stays unchanged.
          </Alert>

          <Text className={classes.modalHint}>
            EVs are converted to editor stat points. Level, IVs, Tera Type, and other unsupported
            details are not retained.
          </Text>

          <Textarea
            label="Pokémon Showdown team text"
            placeholder="Paste your Pokémon Showdown team export here..."
            value={importText}
            onChange={(event) => {
              setImportText(event.currentTarget.value);
              if (importError) setImportError(null);
            }}
            rows={12}
            classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
          />

          {importError && (
            <Alert color="red" role="alert" aria-live="assertive">
              {importError}
            </Alert>
          )}

          <Group justify="flex-end" gap="sm">
            <Button type="button" variant="default" onClick={closeImportModal}>
              Cancel
            </Button>
            <Button
              type="button"
              className={classes.dangerButton}
              disabled={importText.trim().length === 0}
              onClick={handleImportSubmit}
            >
              Replace team
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={exportModalOpen}
        onClose={closeExportModal}
        title="EXPORT SHOWDOWN TEAM"
        size="lg"
        centered
      >
        <Stack gap="sm">
          <Text className={classes.modalHint}>
            Stat points are exported as Level 50 EV equivalents (1 pt = 4 EVs, +8 EVs per additional
            point). Unsupported fields such as IVs or Tera Type are omitted.
          </Text>

          {exportError && (
            <Alert color="red" role="alert" aria-live="assertive">
              {exportError}
            </Alert>
          )}

          <Textarea
            ref={exportTextareaRef}
            label="Pokémon Showdown team text"
            value={exportText}
            readOnly
            rows={12}
            onFocus={(event) => event.currentTarget.select()}
            classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
          />

          {copyState === "error" && copyError && (
            <Alert color="red" role="alert" aria-live="assertive">
              {copyError}
            </Alert>
          )}

          {copyState === "copied" && (
            <Text role="status" aria-live="polite" className={classes.copySuccessText}>
              Copied to clipboard.
            </Text>
          )}

          <Group justify="flex-end" gap="sm">
            <Button type="button" variant="default" onClick={closeExportModal}>
              Close
            </Button>
            <Button
              type="button"
              disabled={!exportText || exportError !== null}
              onClick={() => {
                void handleCopyExport();
              }}
            >
              {copyState === "copied" ? "Copied" : "Copy"}
            </Button>
          </Group>
        </Stack>
      </Modal>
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
  if (!Dex.species.get(slot.id).exists) return null;
  return Sprites.getPokemon(slot.id, { gen, shiny: slot.shiny, gender: slot.gender ?? undefined });
}

function getUnavailableReferences(slot: NonNullable<RosterSlot>): string[] {
  const references: Array<[RosterReferenceKind, string]> = [
    ["species", slot.id],
    ["nature", slot.nature],
  ];
  if (slot.ability) references.push(["ability", slot.ability.id]);
  if (slot.item) references.push(["item", slot.item.id]);
  for (const move of slot.moves) {
    if (move) references.push(["move", move.id]);
  }
  return references.flatMap(([kind, id]) =>
    getRosterReference(kind, id) === null ? [`${kind} (${id})`] : [],
  );
}
