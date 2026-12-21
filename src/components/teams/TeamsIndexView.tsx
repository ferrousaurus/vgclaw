import DeleteTeamModal from "#vgclaw/components/teams/DeleteTeamModal.tsx";
import TeamCard, {
  type DeleteTarget,
  type TeamListItem,
} from "#vgclaw/components/teams/TeamCard.tsx";
import classes from "#vgclaw/components/teams/TeamsIndex.module.css";
import common from "#vgclaw/styles/UiCommon.module.css";
import { Alert, Button } from "@mantine/core";

export default function TeamsIndexView({
  teams,
  isCreating,
  isDeleting,
  createError,
  deleteError,
  teamToDelete,
  onCreateTeam,
  onOpenDelete,
  onCloseDelete,
  onConfirmDelete,
}: Readonly<{
  teams: readonly TeamListItem[];
  isCreating: boolean;
  isDeleting: boolean;
  createError: string | null;
  deleteError: string | null;
  teamToDelete: DeleteTarget | null;
  onCreateTeam: () => void;
  onOpenDelete: (target: DeleteTarget) => void;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;
}>) {
  return (
    <div className={common.stage}>
      <div className={common.frame}>
        <header className={common.topBar}>
          <h1 className={common.topBarTitle}>
            <span className={common.topBarEmblem} aria-hidden="true" />
            <span>TEAM STORAGE</span>
          </h1>
          <div className={common.topBarActions}>
            <span className={common.metaBadge}>BOX {teams.length}</span>
            <Button type="button" onClick={onCreateTeam} loading={isCreating} disabled={isCreating}>
              CREATE NEW
            </Button>
          </div>
        </header>

        {createError && (
          <Alert color="red" role="alert" aria-live="assertive" title="Unable to create team">
            {createError}
          </Alert>
        )}

        {teams.length === 0 ? (
          <div className={classes.emptyPanel}>
            <span className={common.pokeballSocket} aria-hidden="true" />
            <h2 className={classes.emptyTitle}>NO TEAMS YET</h2>
            <p className={classes.emptyText}>
              Create your first team to start building a six-Pokémon roster.
            </p>
            <Button type="button" onClick={onCreateTeam} loading={isCreating} disabled={isCreating}>
              CREATE NEW
            </Button>
          </div>
        ) : (
          <div className={classes.teamsGrid}>
            {teams.map((team) => (
              <TeamCard key={team.id} team={team} isDeleting={isDeleting} onDelete={onOpenDelete} />
            ))}
          </div>
        )}

        <footer className={common.messageStrip}>
          <span>Select a team to edit its party, moves, and stats, or create a new roster.</span>
          <span className={common.continueArrow} aria-hidden="true">
            ▼
          </span>
        </footer>
      </div>

      <DeleteTeamModal
        opened={teamToDelete !== null}
        teamToDelete={teamToDelete}
        isDeleting={isDeleting}
        deleteError={deleteError}
        onClose={onCloseDelete}
        onConfirmDelete={onConfirmDelete}
      />
    </div>
  );
}
