import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getAccountAccess } from "#vgclaw/lib/account-access.ts";
import db from "#vgclaw/lib/db/client.ts";
import { team } from "#vgclaw/lib/db/schema.ts";
import { battleFormatSchema } from "#vgclaw/lib/teams/format.ts";
import { teamNameSchema } from "#vgclaw/lib/teams/name.ts";
import { notesSchema } from "#vgclaw/lib/teams/notes.ts";
import { rosterSchema, type Roster } from "#vgclaw/lib/teams/roster.ts";
import {
  normalizeStoredRoster,
  RosterNormalizationError,
} from "#vgclaw/lib/teams/stored-roster.ts";

/**
 * Resolves the current user from the server-side session AND a fresh user
 * table read. Never trusts a client-supplied user id or a stale session:
 * users who are not admin-approved get the same "unauthenticated" response
 * as signed-out users (existing UI treats both as "please log in").
 */
async function currentApprovedUserId(): Promise<string | null> {
  const access = await getAccountAccess(getRequestHeaders());

  if (access === null || !access.approved) {
    return null;
  }

  return access.id;
}

const teamIdValidator = z.object({ teamId: z.string() });

export type TeamListSlot = {
  id: string;
  shiny: boolean;
  gender: "M" | "F" | "N" | null;
};

export type TeamListRoster = [
  TeamListSlot | null,
  TeamListSlot | null,
  TeamListSlot | null,
  TeamListSlot | null,
  TeamListSlot | null,
  TeamListSlot | null,
];

const listSlotsProjection = sql<TeamListRoster>`(
  select coalesce(
    jsonb_agg(
      case
        when s -> 'id' is null then 'null'::jsonb
        else jsonb_build_object(
          'id', s -> 'id',
          'shiny', s -> 'shiny',
          'gender', s -> 'gender'
        )
      end
      order by idx
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(${team.roster}) with ordinality as elem(s, idx)
)`;

/**
 * Guards against malformed team ids (e.g. "/teams/not-a-uuid").
 * A non-UUID id would make Postgres throw 22P02 on cast, so treat it the
 * same as a missing or unowned team without touching the database.
 */
function isMalformedTeamId(teamId: string): boolean {
  return !z.uuid().safeParse(teamId).success;
}

export const checkTeamSession = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await currentApprovedUserId();

  if (userId === null) {
    return { status: "unauthenticated" } as const;
  }

  return { status: "ok" } as const;
});

export const listTeams = createServerFn({ method: "GET" }).handler(async () => {
  const userId = await currentApprovedUserId();

  if (userId === null) {
    return { status: "unauthenticated" } as const;
  }

  const teams = await db
    .select({ id: team.id, name: team.name, slots: listSlotsProjection })
    .from(team)
    .where(eq(team.userId, userId))
    .orderBy(desc(team.createdAt), team.id);

  return { status: "ok", teams } as const;
});

export const createTeam = createServerFn({ method: "POST" }).handler(async () => {
  const userId = await currentApprovedUserId();

  if (userId === null) {
    return { status: "unauthenticated" } as const;
  }

  const roster: Roster = [null, null, null, null, null, null];
  const [created] = await db.insert(team).values({ userId, roster }).returning();

  return { status: "ok", team: { id: created.id, roster: created.roster } } as const;
});

export const deleteTeam = createServerFn({ method: "POST" })
  .validator(teamIdValidator)
  .handler(async ({ data }) => {
    const userId = await currentApprovedUserId();

    if (userId === null) {
      return { status: "unauthenticated" } as const;
    }

    if (isMalformedTeamId(data.teamId)) {
      return { status: "forbidden" } as const;
    }

    const [deleted] = await db
      .delete(team)
      .where(and(eq(team.id, data.teamId), eq(team.userId, userId)))
      .returning({ id: team.id });

    // A team the user does not own is indistinguishable from a missing one.
    if (deleted === undefined) {
      return { status: "forbidden" } as const;
    }

    return { status: "ok" } as const;
  });

export const getTeam = createServerFn({ method: "GET" })
  .validator(teamIdValidator)
  .handler(async ({ data }) => {
    const userId = await currentApprovedUserId();

    if (userId === null) {
      return { status: "unauthenticated" } as const;
    }

    if (isMalformedTeamId(data.teamId)) {
      return { status: "forbidden" } as const;
    }

    const [found] = await db
      .select()
      .from(team)
      .where(and(eq(team.id, data.teamId), eq(team.userId, userId)));

    // A team the user does not own is indistinguishable from a missing one.
    if (found === undefined) {
      return { status: "forbidden" } as const;
    }

    try {
      const roster = await normalizeStoredRoster(found.roster);
      return {
        status: "ok",
        team: {
          id: found.id,
          name: found.name,
          description: found.description,
          roster,
          battleFormat: found.battleFormat,
        },
      } as const;
    } catch (error) {
      if (!(error instanceof RosterNormalizationError)) {
        throw error;
      }
      const causeMessage = error.cause instanceof Error ? error.cause.message : String(error.cause);
      console.error(`Team roster normalization failed: ${error.message} Cause: ${causeMessage}`);
      return { status: "invalid_roster", message: error.message } as const;
    }
  });

export const saveTeam = createServerFn({ method: "POST" })
  .validator(
    z.object({
      teamId: z.string(),
      name: teamNameSchema,
      description: notesSchema,
      roster: rosterSchema,
      battleFormat: battleFormatSchema,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await currentApprovedUserId();

    if (userId === null) {
      return { status: "unauthenticated" } as const;
    }

    if (isMalformedTeamId(data.teamId)) {
      return { status: "forbidden" } as const;
    }

    const [updated] = await db
      .update(team)
      .set({
        name: data.name,
        description: data.description,
        roster: data.roster,
        battleFormat: data.battleFormat,
      })
      .where(and(eq(team.id, data.teamId), eq(team.userId, userId)))
      .returning();

    // A team the user does not own is indistinguishable from a missing one.
    if (updated === undefined) {
      return { status: "forbidden" } as const;
    }

    return {
      status: "ok",
      team: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        roster: updated.roster,
        battleFormat: updated.battleFormat,
      },
    } as const;
  });
