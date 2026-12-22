import classes from "#vgclaw/components/teams/TeamsIndex.module.css";
import { getSpecies } from "#vgclaw/lib/teams/dex-reference.ts";
import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { Sprites } from "@pkmn/img";
import { Link } from "@tanstack/react-router";

export type TeamListItem = {
  id: string;
  name: string;
  roster: Roster;
};

export type DeleteTarget = {
  id: string;
  name: string;
  speciesSummary: string;
};

function getSpeciesName(slot: NonNullable<RosterSlot>): string {
  const species = getSpecies(slot.id);
  return species.exists ? species.name : slot.id;
}

function getPopulatedSlots(roster: Roster): NonNullable<RosterSlot>[] {
  return roster.filter((slot): slot is NonNullable<RosterSlot> => slot !== null);
}

function TrashIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M5 2h6v1h3v2H2V3h3V2zm-2 4h10v8H3V6zm2 2v4h2V8H5zm4 0v4h2V8H9z" />
    </svg>
  );
}

export default function TeamCard({
  team,
  isDeleting,
  onDelete,
}: Readonly<{
  team: TeamListItem;
  isDeleting: boolean;
  onDelete: (target: DeleteTarget) => void;
}>) {
  const populatedSlots = getPopulatedSlots(team.roster);
  const teamName = team.name.trim() || "Untitled Team";
  const speciesSummary =
    populatedSlots.length > 0
      ? populatedSlots.map((slot) => getSpeciesName(slot)).join(", ")
      : "Empty roster";

  return (
    <article className={classes.teamCard}>
      <div className={classes.teamCardHeader}>
        <Link
          to="/teams/$teamId"
          params={{ teamId: team.id }}
          className={classes.teamCardLink}
          aria-label={`Edit ${teamName}`}
        >
          <span className={classes.teamCardTitle}>
            <span className={classes.cardCursor} aria-hidden="true">
              ▶
            </span>
            <span className={classes.teamCardName}>{teamName}</span>
          </span>
        </Link>
        <div className={classes.teamCardMeta}>
          <span className={classes.teamIdTag}>#{team.id.slice(0, 8)}</span>
          <span className={classes.slotCountBadge}>{populatedSlots.length}/6</span>
          <button
            type="button"
            className={classes.deleteCardButton}
            onClick={() =>
              onDelete({
                id: team.id,
                name: teamName,
                speciesSummary,
              })
            }
            disabled={isDeleting}
            aria-label={`Delete ${teamName}`}
            title={`Delete ${teamName}`}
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
      </div>
    </article>
  );
}
