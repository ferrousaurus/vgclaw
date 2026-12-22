import {
  getAccountStatus,
  listChatModels,
  listGrantUsers,
  listPendingUsers,
  listUserGrants,
} from "#vgclaw/lib/admin/server.ts";
import { getTeamChat, listTeamChats } from "#vgclaw/lib/chats/server.ts";
import { getMyChatModels } from "#vgclaw/lib/models/server.ts";
import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import { getTeam, listTeams } from "#vgclaw/lib/teams/server.ts";
import { queryOptions } from "@tanstack/react-query";

/** Account approval/admin status for the signed-in user. */
export function accountStatusOptions(userId: string | null) {
  return queryOptions({
    queryKey: queryKeys.accountStatus(userId),
    queryFn: () => getAccountStatus(),
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

/** Pending accounts list; consumer enables it only while the admin modal is open. */
export function adminPendingUsersOptions() {
  return queryOptions({
    queryKey: queryKeys.adminPendingUsers(),
    queryFn: () => listPendingUsers(),
  });
}

/** Catalog rows for the admin model section; enabled only while the admin modal is open. */
export function adminChatModelsOptions() {
  return queryOptions({
    queryKey: queryKeys.adminChatModels(),
    queryFn: () => listChatModels(),
  });
}

/** Accounts for grant management; enabled only while the admin modal is open. */
export function adminGrantUsersOptions() {
  return queryOptions({
    queryKey: queryKeys.adminGrantUsers(),
    queryFn: () => listGrantUsers(),
  });
}

/** One selected account's model grants; enabled only while that account is selected. */
export function adminUserGrantsOptions(userId: string) {
  return queryOptions({
    queryKey: queryKeys.adminUserGrants(userId),
    queryFn: () => listUserGrants({ data: { userId } }),
  });
}

/** The caller's granted models and selection; enabled only while the picker is open. */
export function myChatModelsOptions() {
  return queryOptions({
    queryKey: queryKeys.myChatModels(),
    queryFn: () => getMyChatModels(),
  });
}

/** Teams list; query data is the server result (`unauthenticated` | `ok`). */
export function teamsListOptions() {
  return queryOptions({
    queryKey: queryKeys.teamsList(),
    queryFn: () => listTeams(),
  });
}

/** Team detail; query data is the server result
 * (`unauthenticated` | `forbidden` | `invalid_roster` | `ok`). */
export function teamDetailOptions(teamId: string) {
  return queryOptions({
    queryKey: queryKeys.team(teamId),
    queryFn: () => getTeam({ data: { teamId } }),
  });
}

/** Saved chats for a team; query data is the server result (`unauthenticated` | `forbidden` | `ok`). */
export function teamChatsOptions(teamId: string) {
  return queryOptions({
    queryKey: queryKeys.teamChats(teamId),
    queryFn: () => listTeamChats({ data: { teamId } }),
  });
}

/** One saved chat; query data is the server result
 * (`unauthenticated` | `forbidden` | `ok`). */
export function teamChatDetailOptions(teamId: string, chatId: string) {
  return queryOptions({
    queryKey: queryKeys.teamChat(teamId, chatId),
    queryFn: () => getTeamChat({ data: { teamId, chatId } }),
  });
}
