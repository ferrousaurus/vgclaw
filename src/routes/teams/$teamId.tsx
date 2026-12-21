import TeamChats from "#vgclaw/components/chat/TeamChats.tsx";
import {
  applySlotSpeciesChange,
  getOtherSpecies,
  PartySlotCard,
} from "#vgclaw/components/teams/PartySlotCard.tsx";
import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import { teamDetailOptions } from "#vgclaw/lib/queries.ts";
import { applySuggestion } from "#vgclaw/lib/teams/advisor-suggest.ts";
import { battleFormatSchema, type BattleFormat } from "#vgclaw/lib/teams/format.ts";
import { maxTeamNameLength } from "#vgclaw/lib/teams/name.ts";
import { maxNotesLength } from "#vgclaw/lib/teams/notes.ts";
import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { saveTeam } from "#vgclaw/lib/teams/server.ts";
import { exportRoster, importRoster } from "#vgclaw/lib/teams/showdown.ts";
import common from "#vgclaw/styles/UiCommon.module.css";
import {
  Alert,
  Button,
  Dialog,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  TextInput,
  VisuallyHidden,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { noop, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useId, useRef, useState } from "react";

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

type TeamSnapshot = {
  name: string;
  description: string;
  roster: Roster;
  battleFormat: BattleFormat;
};

function isSameSnapshot(a: TeamSnapshot, b: TeamSnapshot): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    a.roster === b.roster &&
    a.battleFormat === b.battleFormat
  );
}

function TeamPage() {
  const { teamId } = Route.useParams();
  const teamQuery = useQuery(teamDetailOptions(teamId));
  const { data } = teamQuery;

  if (teamQuery.isPending) {
    return (
      <div className={`${common.stage} ${common.stageCentered}`}>
        <div className={common.dialogueBox} role="status">
          <span className={common.pokeballSocket} aria-hidden="true" />
          <h1 className={common.dialogueTitle}>LOADING TEAM...</h1>
        </div>
      </div>
    );
  }

  if (teamQuery.isError || data === undefined) {
    const message =
      teamQuery.error instanceof Error && teamQuery.error.message
        ? teamQuery.error.message
        : "Could not load this team. Please try again.";

    return (
      <div className={`${common.stage} ${common.stageCentered}`}>
        <div className={common.dialogueBox} role="alert">
          <span className={common.pokeballSocket} aria-hidden="true" />
          <h1 className={common.dialogueTitle}>TEAM COULD NOT BE LOADED</h1>
          <p className={common.dialogueBody}>{message}</p>
          <Button type="button" onClick={() => void teamQuery.refetch()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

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
      initialName={data.team.name}
      initialDescription={data.team.description}
      initialRoster={data.team.roster}
      initialBattleFormat={data.team.battleFormat}
    />
  );
}

function TeamEditor({
  teamId,
  initialName,
  initialDescription,
  initialRoster,
  initialBattleFormat,
}: Readonly<{
  teamId: string;
  initialName: string;
  initialDescription: string;
  initialRoster: Roster;
  initialBattleFormat: BattleFormat;
}>) {
  const [name, setName] = useState<string>(() => initialName);
  const [description, setDescription] = useState<string>(() => initialDescription);
  const [roster, setRoster] = useState<Roster>(() => initialRoster);
  const [battleFormat, setBattleFormat] = useState<BattleFormat>(() => initialBattleFormat);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [teamNotesModalOpen, setTeamNotesModalOpen] = useState(false);
  const [activeNotesSlotIndex, setActiveNotesSlotIndex] = useState<number | null>(null);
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
  const advisorFocusFrameRef = useRef<number | null>(null);

  const queryClient = useQueryClient();
  const saveTeamFn = useServerFn(saveTeam);
  const saveTeamMutation = useMutation({
    mutationFn: async (snapshot: TeamSnapshot) => {
      const result = await saveTeamFn({
        data: {
          teamId,
          name: snapshot.name,
          description: snapshot.description,
          roster: snapshot.roster,
          battleFormat: snapshot.battleFormat,
        },
      });
      if (result.status === "unauthenticated") {
        throw new Error("Please log in to save changes.");
      }
      if (result.status === "forbidden") {
        throw new Error("This team is not associated with you.");
      }
      return result.team;
    },
  });
  const latestSnapshotRef = useRef<TeamSnapshot>({
    name: initialName,
    description: initialDescription,
    roster: initialRoster,
    battleFormat: initialBattleFormat,
  });
  const lastPersistedSnapshotRef = useRef<TeamSnapshot>({
    name: initialName,
    description: initialDescription,
    roster: initialRoster,
    battleFormat: initialBattleFormat,
  });
  const isFlushingRef = useRef(false);
  const isMountedRef = useRef(true);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const flushSaveRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      // Pending edits must still save after leaving the editor; flushSave's in-flight guard
      // and isMountedRef-guarded setState make that safe.
      if (!isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)) {
        void flushSaveRef.current();
      }
      if (copyResetTimerRef.current !== null) {
        clearTimeout(copyResetTimerRef.current);
        copyResetTimerRef.current = null;
      }
      if (advisorFocusFrameRef.current !== null) {
        cancelAnimationFrame(advisorFocusFrameRef.current);
        advisorFocusFrameRef.current = null;
      }
    };
  }, []);

  async function flushSave() {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (isFlushingRef.current) {
      return;
    }
    if (isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)) {
      return;
    }

    if (isMountedRef.current) {
      setSaveStatus("saving");
      setSaveError(null);
    }

    // Synchronous lock, immune to render timing, matching the original isSavingRef guarantee.
    isFlushingRef.current = true;
    try {
      while (!isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)) {
        const snapshotToSave = latestSnapshotRef.current;
        const savedTeam = await saveTeamMutation.mutateAsync(snapshotToSave);
        lastPersistedSnapshotRef.current = snapshotToSave;
        // Advance the shared cache to the persisted snapshot. The live editor draft is
        // local state and is never overwritten by this.
        queryClient.setQueryData(teamDetailOptions(teamId).queryKey, {
          status: "ok",
          team: savedTeam,
        });
      }

      // Invalidating the list keeps the index fresh; the detail cache was already advanced
      // to the saved team.
      queryClient.invalidateQueries({ queryKey: queryKeys.teamsList() });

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
      isFlushingRef.current = false;
    }
  }

  useEffect(() => {
    flushSaveRef.current = flushSave;
  });

  useEffect(() => {
    const nextSnapshot: TeamSnapshot = { name, description, roster, battleFormat };
    latestSnapshotRef.current = nextSnapshot;

    if (isSameSnapshot(nextSnapshot, lastPersistedSnapshotRef.current)) {
      // isPending is intentionally not an effect dependency: re-running the debounce effect
      // when a save starts or ends would schedule extra saves.
      if (!saveTeamMutation.isPending) {
        // oxlint-disable-next-line react/set-state-in-effect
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
    // oxlint-disable-next-line react/exhaustive-deps
  }, [name, description, roster, battleFormat]);

  function updateSlotAt(
    index: number,
    update: (slot: NonNullable<RosterSlot>) => NonNullable<RosterSlot>,
  ) {
    setRoster((current) => {
      const slot = current[index];
      if (!slot) {
        return current;
      }

      const next: Roster = [...current];
      next[index] = update(slot);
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
      setActiveNotesSlotIndex(null);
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

    if (!exportText) {
      return;
    }

    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopyState("error");
      setCopyError("Clipboard access is unavailable. Select the text above and copy it manually.");
      exportTextareaRef.current?.focus();
      exportTextareaRef.current?.select();
      return;
    }

    try {
      await navigator.clipboard.writeText(exportText);
      if (!isMountedRef.current) {
        return;
      }
      setCopyState("copied");
      setCopyError(null);
      copyResetTimerRef.current = setTimeout(() => {
        copyResetTimerRef.current = null;
        if (isMountedRef.current) {
          setCopyState("idle");
        }
      }, 2000);
    } catch {
      if (!isMountedRef.current) {
        return;
      }
      setCopyState("error");
      setCopyError("Could not copy to clipboard. Select the text above and copy it manually.");
      exportTextareaRef.current?.focus();
      exportTextareaRef.current?.select();
    }
  }
  function openAdvisor() {
    if (advisorFocusFrameRef.current !== null) {
      cancelAnimationFrame(advisorFocusFrameRef.current);
    }
    setAdvisorOpen(true);
    advisorFocusFrameRef.current = requestAnimationFrame(() => {
      advisorFocusFrameRef.current = null;
      advisorCloseRef.current?.focus();
    });
  }

  function closeAdvisor() {
    if (advisorFocusFrameRef.current !== null) {
      cancelAnimationFrame(advisorFocusFrameRef.current);
      advisorFocusFrameRef.current = null;
    }
    setAdvisorOpen(false);
    advisorFabRef.current?.focus();
  }

  const effectiveActiveNotesSlotIndex =
    activeNotesSlotIndex !== null && roster[activeNotesSlotIndex] !== null
      ? activeNotesSlotIndex
      : null;

  useEffect(() => {
    if (
      !isMobile ||
      !advisorOpen ||
      importModalOpen ||
      exportModalOpen ||
      teamNotesModalOpen ||
      effectiveActiveNotesSlotIndex !== null
    ) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (advisorFocusFrameRef.current !== null) {
          cancelAnimationFrame(advisorFocusFrameRef.current);
          advisorFocusFrameRef.current = null;
        }
        setAdvisorOpen(false);
        advisorFabRef.current?.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    isMobile,
    advisorOpen,
    importModalOpen,
    exportModalOpen,
    teamNotesModalOpen,
    effectiveActiveNotesSlotIndex,
  ]);

  const advisorChat = (
    <TeamChats
      key={teamId}
      teamId={teamId}
      className={classes.chatBody}
      teamAdvisor={{ roster, battleFormat, description }}
      teamSuggestions={{
        onApply: (group, optionIndex) => {
          setRoster((current) => {
            const result = applySuggestion({ roster: current, battleFormat }, group, optionIndex);
            return result.status === "applied" ? result.roster : current;
          });
        },
        saveStatus,
        saveError,
        onRetrySave: () => {
          void flushSave();
        },
      }}
      emptyHint="Ask for a team review, a slot candidate, or a moveset comparison. The Advisor can check your current party, including unsaved edits, and offer changes you can apply with a suggestion button. Nothing changes until you choose an option. Reference-data checks do not guarantee current regulation legality."
    />
  );

  return (
    <div className={classes.stage}>
      <div className={classes.frame}>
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
                  setName(event.currentTarget.value);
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
              onClick={() => setTeamNotesModalOpen(true)}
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
                  setBattleFormat(parsed.data);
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
              <span>
                <div className={classes.headerActions}>
                  <Button.Group>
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
                  </Button.Group>
                  <span>{populatedCount}/6</span>
                </div>
              </span>
            </div>

            <div className={classes.partyList}>
              {roster.map((slot, index) => (
                <PartySlotCard
                  key={index}
                  slot={slot}
                  slotIndex={index}
                  excludedSpecies={getOtherSpecies(roster, index)}
                  onChangeSpecies={(id) => {
                    if (id === null && activeNotesSlotIndex === index) {
                      setActiveNotesSlotIndex(null);
                    }
                    setRoster((current) => applySlotSpeciesChange(current, index, id));
                  }}
                  onUpdateSlot={(update) => updateSlotAt(index, update)}
                  classes={classes}
                  saveStatus={saveStatus}
                  saveError={saveError}
                  onRetrySave={() => {
                    void flushSave();
                  }}
                  notesOpen={effectiveActiveNotesSlotIndex === index}
                  onNotesOpenChange={(open) => {
                    setActiveNotesSlotIndex((current) => {
                      if (open) {
                        return index;
                      }
                      if (current === index) {
                        return null;
                      }
                      return current;
                    });
                  }}
                />
              ))}
            </div>
          </section>
        </div>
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
            onClick={() => (advisorOpen ? closeAdvisor() : openAdvisor())}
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
                onClick={closeAdvisor}
              >
                ×
              </button>
            </header>

            {advisorChat}
          </Dialog>
        </>
      )}

      <Modal
        opened={teamNotesModalOpen}
        onClose={() => setTeamNotesModalOpen(false)}
        title="TEAM NOTES"
        size="lg"
        centered
      >
        <Stack gap="sm">
          <Textarea
            label="Team notes"
            placeholder="Add team strategy, lead plans, matchup notes, or speed tiers..."
            maxLength={maxNotesLength}
            value={description}
            autosize
            minRows={6}
            maxRows={14}
            classNames={{ input: classes.showdownTextarea, label: classes.fieldLabel }}
            onChange={(event) => {
              setDescription(event.currentTarget.value);
            }}
          />

          <div className={classes.modalNotesMeta}>
            <Text className={classes.modalHint}>Changes save automatically.</Text>
            <Text className={classes.modalHint}>
              {description.length}/{maxNotesLength}
            </Text>
          </div>

          <div className={classes.modalFooterRow}>
            <div className={classes.modalSaveStatus}>
              {saveStatus === "saving" && (
                <span role="status" aria-live="polite">
                  Saving...
                </span>
              )}
              {saveStatus === "saved" && (
                <span role="status" aria-live="polite">
                  Saved
                </span>
              )}
              {saveStatus === "error" && (
                <>
                  <span role="alert" className={classes.modalSaveError}>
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
            <Button type="button" variant="default" onClick={() => setTeamNotesModalOpen(false)}>
              Close
            </Button>
          </div>
        </Stack>
      </Modal>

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
              if (importError) {
                setImportError(null);
              }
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
  // Fire-and-forget loader: the query warms the cache without blocking
  // navigation, and a failed prefetch must not break the route.
  loader: ({ context, params }) =>
    context.queryClient.query(teamDetailOptions(params.teamId)).catch(noop), // eslint-disable-line promise/prefer-await-to-then
  component: TeamPage,
});
