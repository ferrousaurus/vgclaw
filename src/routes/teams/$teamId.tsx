import { applySlotSpeciesChange } from "#vgclaw/components/teams/PartySlotCard.tsx";
import TeamEditorAdvisor from "#vgclaw/components/teams/TeamEditorAdvisor.tsx";
import TeamEditorChat from "#vgclaw/components/teams/TeamEditorChat.tsx";
import TeamEditorExportModal from "#vgclaw/components/teams/TeamEditorExportModal.tsx";
import TeamEditorHeader from "#vgclaw/components/teams/TeamEditorHeader.tsx";
import TeamEditorImportModal from "#vgclaw/components/teams/TeamEditorImportModal.tsx";
import TeamEditorNotesModal from "#vgclaw/components/teams/TeamEditorNotesModal.tsx";
import TeamEditorPartyRail from "#vgclaw/components/teams/TeamEditorPartyRail.tsx";
import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { useTeamEditor } from "#vgclaw/components/teams/use-team-editor.ts";
import { teamDetailOptions } from "#vgclaw/lib/queries.ts";
import { applySuggestion } from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { getTeamEditorTitle } from "#vgclaw/lib/teams/title.ts";
import common from "#vgclaw/styles/UiCommon.module.css";
import { Button } from "@mantine/core";
import { noop, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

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
  const editor = useTeamEditor(
    teamId,
    initialName,
    initialDescription,
    initialRoster,
    initialBattleFormat,
  );
  const { autosave, exportModal, importModal, advisorPanel } = editor;

  return (
    <div className={classes.stage}>
      <div className={classes.frame}>
        <TeamEditorHeader
          name={autosave.name}
          onNameChange={(value) => autosave.setName(value)}
          description={autosave.description}
          onOpenNotes={() => editor.setTeamNotesModalOpen(true)}
          battleFormat={autosave.battleFormat}
          onBattleFormatChange={(value) => autosave.setBattleFormat(value)}
          saveStatus={autosave.saveStatus}
          saveError={autosave.saveError}
          onRetrySave={() => {
            void autosave.flushSave();
          }}
        />

        <div className={classes.workspace}>
          <TeamEditorPartyRail
            roster={autosave.roster}
            populatedCount={exportModal.populatedCount}
            effectiveActiveNotesSlotIndex={editor.effectiveActiveNotesSlotIndex}
            onImport={() => importModal.openImportModal()}
            onExport={() => exportModal.openExportModal()}
            onChangeSpecies={(index, id) => {
              if (id === null && editor.activeNotesSlotIndex === index) {
                editor.setActiveNotesSlotIndex(null);
              }
              autosave.setRoster((current) => applySlotSpeciesChange(current, index, id));
            }}
            onUpdateSlot={(index, update) => editor.updateSlotAt(index, update)}
            onSlotNotesOpenChange={(index, open) => {
              editor.setActiveNotesSlotIndex((current) => {
                if (open) {
                  return index;
                }
                if (current === index) {
                  return null;
                }
                return current;
              });
            }}
            saveStatus={autosave.saveStatus}
            saveError={autosave.saveError}
            onRetrySave={() => {
              void autosave.flushSave();
            }}
          />
        </div>
      </div>

      <TeamEditorAdvisor
        isSmallViewport={editor.isSmallViewport}
        advisorOpen={advisorPanel.advisorOpen}
        advisorDialogId={advisorPanel.advisorDialogId}
        advisorTitleId={advisorPanel.advisorTitleId}
        advisorFabRef={advisorPanel.advisorFabRef}
        advisorCloseRef={advisorPanel.advisorCloseRef}
        onOpen={() => advisorPanel.openAdvisor()}
        onClose={() => advisorPanel.closeAdvisor()}
        advisorChat={
          <TeamEditorChat
            teamId={teamId}
            roster={autosave.roster}
            battleFormat={autosave.battleFormat}
            description={autosave.description}
            saveStatus={autosave.saveStatus}
            saveError={autosave.saveError}
            onApply={(group, optionIndex) => {
              autosave.setRoster((current) => {
                const result = applySuggestion(
                  { roster: current, battleFormat: autosave.battleFormat },
                  group,
                  optionIndex,
                );
                return result.status === "applied" ? result.roster : current;
              });
            }}
            onRetrySave={() => {
              void autosave.flushSave();
            }}
            onDeleteModalOpenChange={(open) => editor.setChatDeleteModalOpen(open)}
          />
        }
      />

      <TeamEditorNotesModal
        opened={editor.teamNotesModalOpen}
        description={autosave.description}
        onDescriptionChange={(value) => autosave.setDescription(value)}
        saveStatus={autosave.saveStatus}
        saveError={autosave.saveError}
        onRetrySave={() => {
          void autosave.flushSave();
        }}
        onClose={() => editor.setTeamNotesModalOpen(false)}
      />

      <TeamEditorImportModal
        opened={importModal.importModalOpen}
        importText={importModal.importText}
        importError={importModal.importError}
        onTextChange={importModal.handleImportTextChange}
        onClose={() => importModal.closeImportModal()}
        onSubmit={importModal.handleImportSubmit}
      />

      <TeamEditorExportModal
        opened={exportModal.exportModalOpen}
        exportText={exportModal.exportText}
        exportError={exportModal.exportError}
        copyState={exportModal.copyState}
        copyError={exportModal.copyError}
        exportTextareaRef={exportModal.exportTextareaRef}
        onClose={() => exportModal.closeExportModal()}
        onCopy={() => {
          void exportModal.handleCopyExport();
        }}
      />
    </div>
  );
}

export const Route = createFileRoute("/teams/$teamId")({
  // Fire-and-forget loader: the query warms the cache without blocking
  // navigation, and a failed prefetch must not break the route.
  loader: ({ context, params }) =>
    context.queryClient.query(teamDetailOptions(params.teamId)).catch(noop), // eslint-disable-line promise/prefer-await-to-then
  head: ({ match }) => ({ meta: [{ title: getTeamEditorTitle(match.loaderData) }] }),
  component: TeamPage,
});
