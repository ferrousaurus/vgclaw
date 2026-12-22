import type { UIMessage } from "@tanstack/ai";
import { and, desc, eq, exists, sql } from "drizzle-orm";
import { z } from "zod";
import db from "#vgclaw/lib/db/client.ts";
import { team, teamChat, user } from "#vgclaw/lib/db/schema.ts";
import type { TeamChatRecord, TeamChatSummary } from "#vgclaw/lib/chats/types.ts";

export const DEFAULT_TEAM_CHAT_TITLE = "New chat";
export const MAX_TEAM_CHAT_TITLE_LENGTH = 80;

export function isUuid(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

/**
 * Team ownership by a currently approved account is the sole authorization
 * rule for every chat read and write. Malformed ids return false without
 * touching Postgres so UUID casts never throw.
 */
function isOwnedTeamQuery(userId: string, teamId: string) {
  return db
    .select({ id: team.id })
    .from(team)
    .innerJoin(user, eq(team.userId, user.id))
    .where(and(eq(team.id, teamId), eq(team.userId, userId), eq(user.approved, true)));
}

async function userOwnsTeam(userId: string, teamId: string): Promise<boolean> {
  if (!isUuid(teamId)) {
    return false;
  }

  const [owned] = await isOwnedTeamQuery(userId, teamId).limit(1);
  return owned !== undefined;
}

export function deriveTeamChatTitle(messages: readonly UIMessage[]): string {
  for (const message of messages) {
    if (message.role !== "user") {
      continue;
    }
    for (const part of message.parts) {
      if (part.type !== "text") {
        continue;
      }
      const normalized = part.content.trim().replaceAll(/\s+/g, " ");
      if (normalized.length > 0) {
        return normalized.slice(0, MAX_TEAM_CHAT_TITLE_LENGTH).trim();
      }
    }
  }
  return DEFAULT_TEAM_CHAT_TITLE;
}

export async function listTeamChatsForUser(
  userId: string,
  teamId: string,
): Promise<TeamChatSummary[] | null> {
  if (!isUuid(teamId)) {
    return null;
  }

  const chats = await db
    .select({ id: teamChat.id, title: teamChat.title, updatedAt: teamChat.updatedAt })
    .from(teamChat)
    .where(and(eq(teamChat.teamId, teamId), exists(isOwnedTeamQuery(userId, teamId))))
    .orderBy(desc(teamChat.updatedAt), desc(teamChat.id));

  if (chats.length > 0) {
    return chats;
  }

  // Empty results are ambiguous: the team may be owned with no chats, or the
  // caller may no longer own an approved account. Re-check to distinguish.
  return (await userOwnsTeam(userId, teamId)) ? [] : null;
}

export async function createTeamChatForUser(
  userId: string,
  teamId: string,
): Promise<TeamChatRecord | null> {
  if (!isUuid(teamId)) {
    return null;
  }

  // INSERT ... SELECT keeps authorization and insertion in one statement so a
  // concurrent delete or approval revocation cannot slip between them.
  const [created] = await db
    .insert(teamChat)
    .select((qb) =>
      qb
        .select({ teamId: team.id })
        .from(team)
        .innerJoin(user, eq(team.userId, user.id))
        .where(and(eq(team.id, teamId), eq(team.userId, userId), eq(user.approved, true))),
    )
    .returning({
      id: teamChat.id,
      title: teamChat.title,
      updatedAt: teamChat.updatedAt,
      messages: teamChat.messages,
      revision: teamChat.revision,
    });

  return created ?? null;
}

export async function getOwnedTeamChat(
  userId: string,
  teamId: string,
  chatId: string,
): Promise<TeamChatRecord | null> {
  if (!isUuid(teamId) || !isUuid(chatId)) {
    return null;
  }

  const [found] = await db
    .select({
      id: teamChat.id,
      title: teamChat.title,
      updatedAt: teamChat.updatedAt,
      messages: teamChat.messages,
      revision: teamChat.revision,
    })
    .from(teamChat)
    .innerJoin(team, eq(teamChat.teamId, team.id))
    .innerJoin(user, eq(team.userId, user.id))
    .where(
      and(
        eq(teamChat.id, chatId),
        eq(teamChat.teamId, teamId),
        eq(team.userId, userId),
        eq(user.approved, true),
      ),
    )
    .limit(1);

  return found ?? null;
}

export async function deleteOwnedTeamChat(
  userId: string,
  teamId: string,
  chatId: string,
): Promise<boolean> {
  if (!isUuid(teamId) || !isUuid(chatId)) {
    return false;
  }

  // The ownership exists-check keeps authorization and removal in one
  // statement, so a chat the user cannot delete is indistinguishable from a
  // missing one.
  const [deleted] = await db
    .delete(teamChat)
    .where(
      and(
        eq(teamChat.id, chatId),
        eq(teamChat.teamId, teamId),
        exists(isOwnedTeamQuery(userId, teamId)),
      ),
    )
    .returning({ id: teamChat.id });

  return deleted !== undefined;
}

export async function saveOwnedTeamChat(
  userId: string,
  teamId: string,
  chatId: string,
  messages: UIMessage[],
  expectedRevision: number,
): Promise<TeamChatRecord | null> {
  if (
    !isUuid(teamId) ||
    !isUuid(chatId) ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    return null;
  }

  // Postgres keeps microseconds while JS Date only carries milliseconds.
  // Advancing by at least 1ms keeps JSON timestamps strictly increasing for
  // lists sorted by updatedAt, even when saves happen within the same tick.
  const [updated] = await db
    .update(teamChat)
    .set({
      title: deriveTeamChatTitle(messages),
      messages,
      revision: expectedRevision + 1,
      updatedAt: sql`greatest(now()::timestamp, ${teamChat.updatedAt} + interval '1 millisecond')`,
    })
    .where(
      and(
        eq(teamChat.id, chatId),
        eq(teamChat.teamId, teamId),
        eq(teamChat.revision, expectedRevision),
        exists(isOwnedTeamQuery(userId, teamId)),
      ),
    )
    .returning({
      id: teamChat.id,
      title: teamChat.title,
      updatedAt: teamChat.updatedAt,
      messages: teamChat.messages,
      revision: teamChat.revision,
    });

  return updated ?? null;
}
