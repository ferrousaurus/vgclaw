import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { createTeam, listTeams } from "#vgclaw/lib/teams/server.ts";
import common from "#vgclaw/styles/EmeraldCommon.module.css";
import classes from "#vgclaw/components/teams/TeamsIndex.module.css";
import { Alert, Button } from "@mantine/core";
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

function TeamsIndexPage() {
  const data = Route.useLoaderData();
  const createTeamFn = useServerFn(createTeam);
  const navigate = useNavigate();
  const router = useRouter();

  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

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
                <Link
                  key={team.id}
                  to="/teams/$teamId"
                  params={{ teamId: team.id }}
                  className={classes.teamCardLink}
                >
                  <article className={classes.teamCard}>
                    <div className={classes.teamCardHeader}>
                      <span className={classes.teamCardTitle}>
                        <span className={classes.cardCursor} aria-hidden="true">
                          ▶
                        </span>
                        <span>TEAM {teamNumber}</span>
                      </span>
                      <div className={classes.teamCardMeta}>
                        <span className={classes.teamIdTag}>#{team.id.slice(0, 8)}</span>
                        <span className={classes.slotCountBadge}>{populatedSlots.length}/6</span>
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
                </Link>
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
    </div>
  );
}
