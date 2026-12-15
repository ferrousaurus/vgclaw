import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { createTeam, deleteTeam, listTeams } from "#vgclaw/lib/teams/server.ts";
import common from "#vgclaw/styles/EmeraldCommon.module.css";
import classes from "#vgclaw/components/teams/TeamsIndex.module.css";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { Dex } from "@pkmn/dex";
import { Sprites } from "@pkmn/img";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

export const Route = createFileRoute("/teams/")({
  loader: () => listTeams(),
  component: TeamsIndexPage,
});

function getSpeciesName(slot: NonNullable<RosterSlot>): string {
  const species = Dex.species.get(slot.id);
  return species.exists ? species.name : slot.id;
}

function getPopulatedSlots(roster: Roster): NonNullable<RosterSlot>[] {
  return roster.filter((slot): slot is NonNullable<RosterSlot> => slot !== null);
}

type DeleteTarget = {
  id: string;
  teamNumber: number;
  speciesSummary: string;
};

function TrashIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M5 2h6v1h3v2H2V3h3V2zm-2 4h10v8H3V6zm2 2v4h2V8H5zm4 0v4h2V8H9z" />
    </svg>
  );
}

function TeamsIndexPage() {
  const data = Route.useLoaderData();
  const createTeamFn = useServerFn(createTeam);
  const deleteTeamFn = useServerFn(deleteTeam);
  const navigate = useNavigate();
  const router = useRouter();

  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [teamToDelete, setTeamToDelete] = useState<DeleteTarget | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function openDeleteModal(target: DeleteTarget) {
    if (isDeleting) return;
    setDeleteError(null);
    setTeamToDelete(target);
  }

  function closeDeleteModal() {
    if (isDeleting) return;
    setDeleteError(null);
    setTeamToDelete(null);
  }

  async function handleConfirmDelete() {
    if (isDeleting || teamToDelete === null) return;

    setDeleteError(null);
    setIsDeleting(true);

    try {
      const result = await deleteTeamFn({ data: { teamId: teamToDelete.id } });

      if (result.status === "unauthenticated") {
        setTeamToDelete(null);
        await router.invalidate();
        return;
      }

      if (result.status === "forbidden") {
        setDeleteError(
          "This team could not be deleted. It may have already been removed or you no longer have access.",
        );
        return;
      }

      setTeamToDelete(null);
      await router.invalidate();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Unable to delete team. Please try again.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleCreateTeam() {
    if (isCreating) return;

    setCreateError(null);
    setIsCreating(true);

    try {
      const result = await createTeamFn();

      if (result.status === "unauthenticated") {
        await router.invalidate();
        return;
      }

      await navigate({
        to: "/teams/$teamId",
        params: { teamId: result.team.id },
      });
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Unable to create team. Please try again.",
      );
    } finally {
      setIsCreating(false);
    }
  }

  if (data.status === "unauthenticated") {
    return (
      <div className={`${common.stage} ${common.stageCentered}`}>
        <div className={common.dialogueBox}>
          <span className={common.pokeballSocket} aria-hidden="true" />
          <h1 className={common.dialogueTitle}>PLEASE LOG IN</h1>
          <p className={common.dialogueBody}>
            Sign in from the top bar to view and create your teams.
          </p>
        </div>
      </div>
    );
  }

  const { teams } = data;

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
            <Button
              type="button"
              onClick={handleCreateTeam}
              loading={isCreating}
              disabled={isCreating}
            >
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
            <Button
              type="button"
              onClick={handleCreateTeam}
              loading={isCreating}
              disabled={isCreating}
            >
              CREATE NEW
            </Button>
          </div>
        ) : (
          <div className={classes.teamsGrid}>
            {teams.map((team, index) => {
              const populatedSlots = getPopulatedSlots(team.roster);
              const teamNumber = teams.length - index;
              const speciesSummary =
                populatedSlots.length > 0
                  ? populatedSlots.map(getSpeciesName).join(", ")
                  : "Empty roster";

              return (
                <article key={team.id} className={classes.teamCard}>
                  <div className={classes.teamCardHeader}>
                    <Link
                      to="/teams/$teamId"
                      params={{ teamId: team.id }}
                      className={classes.teamCardLink}
                      aria-label={`Edit Team ${teamNumber}`}
                    >
                      <span className={classes.teamCardTitle}>
                        <span className={classes.cardCursor} aria-hidden="true">
                          ▶
                        </span>
                        <span>TEAM {teamNumber}</span>
                      </span>
                    </Link>
                    <div className={classes.teamCardMeta}>
                      <span className={classes.teamIdTag}>#{team.id.slice(0, 8)}</span>
                      <span className={classes.slotCountBadge}>{populatedSlots.length}/6</span>
                      <button
                        type="button"
                        className={classes.deleteCardButton}
                        onClick={() =>
                          openDeleteModal({
                            id: team.id,
                            teamNumber,
                            speciesSummary,
                          })
                        }
                        disabled={isDeleting}
                        aria-label={`Delete Team ${teamNumber}`}
                        title={`Delete Team ${teamNumber}`}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </div>

                  <div className={classes.teamCardBody}>
                    <div className={classes.miniRoster} aria-hidden="true">
                      {team.roster.map((slot, slotIdx) => {
                        const sprite = slot
                          ? Sprites.getPokemon(slot.id, {
                              gen: "gen5",
                              shiny: slot.shiny,
                              gender: slot.gender ?? undefined,
                            })
                          : null;

                        return (
                          <div
                            key={slotIdx}
                            className={`${classes.miniSlot} ${slot ? "" : classes.miniSlotEmpty}`}
                          >
                            {sprite ? (
                              <img
                                src={sprite.url}
                                width={sprite.w}
                                height={sprite.h}
                                alt=""
                                className={classes.miniSprite}
                              />
                            ) : (
                              <span className={classes.miniBall} />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <p className={classes.speciesSummary}>{speciesSummary}</p>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <footer className={common.messageStrip}>
          <span>Select a team to edit its party, moves, and stats, or create a new roster.</span>
          <span className={common.continueArrow} aria-hidden="true">
            ▼
          </span>
        </footer>
      </div>

      <Modal
        opened={teamToDelete !== null}
        onClose={closeDeleteModal}
        title="DELETE TEAM"
        centered
        closeOnClickOutside={!isDeleting}
        closeOnEscape={!isDeleting}
        withCloseButton={!isDeleting}
      >
        {teamToDelete && (
          <Stack gap="sm" aria-busy={isDeleting}>
            <Text className={classes.deletePrompt}>
              Delete <strong>TEAM {teamToDelete.teamNumber}</strong> (
              <span className={classes.deleteTeamId}>#{teamToDelete.id.slice(0, 8)}</span>)?
            </Text>

            <Text className={classes.deleteRosterSummary}>{teamToDelete.speciesSummary}</Text>

            <Alert role="note" className={classes.deleteWarning}>
              This permanently deletes the team and its roster. This action cannot be undone.
            </Alert>

            {deleteError && (
              <Alert color="red" role="alert" aria-live="assertive" title="Unable to delete team">
                {deleteError}
              </Alert>
            )}

            <Group justify="flex-end" gap="sm">
              <Button
                type="button"
                variant="default"
                data-autofocus
                onClick={closeDeleteModal}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className={classes.dangerButton}
                loading={isDeleting}
                disabled={isDeleting}
                onClick={handleConfirmDelete}
              >
                {isDeleting ? "Deleting..." : "Delete team"}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </div>
  );
}
