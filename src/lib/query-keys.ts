/**
 * Single source of truth for query keys.
 *
 * Reads keep the server-function result object (the `{ status: ... }` union) as
 * query data; components branch on `status` exactly as they did on loader
 * data. Mutations map non-ok statuses to thrown `Error`s with user-facing
 * messages instead.
 *
 * Account-scoped keys sit under a root prefix that Root clears whenever the
 * session user changes, so one account's cached private data never leaks into
 * the next session. Query keys are not an access-control check: every server
 * function re-authorizes against a fresh database read.
 */
export const queryKeyRoots = {
  accountStatus: ["account-status"] as const,
  admin: ["admin"] as const,
  chatModels: ["chat-models"] as const,
  themePreference: ["theme-preference"] as const,
  teams: ["teams"] as const,
};

export const queryKeys = {
  accountStatus: (userId: string | null) => [...queryKeyRoots.accountStatus, userId] as const,
  adminPendingUsers: () => [...queryKeyRoots.admin, "pending-users"] as const,
  /** Catalog rows for the admin model section. */
  adminChatModels: () => [...queryKeyRoots.admin, "chat-models"] as const,
  /** Accounts for grant management. */
  adminGrantUsers: () => [...queryKeyRoots.admin, "grant-users"] as const,
  /** One selected account's model grants. */
  adminUserGrants: (userId: string) => [...queryKeyRoots.admin, "grant-users", userId] as const,
  /** The caller's granted models and selection; account-scoped, cleared with the chatModels root. */
  myChatModels: () => [...queryKeyRoots.chatModels, "my"] as const,
  themePreference: (userId: string) => [...queryKeyRoots.themePreference, userId] as const,
  /** Teams list. Sits under the teams root but does not prefix team details,
   * so it can be invalidated without touching detail caches. */
  teamsList: () => [...queryKeyRoots.teams, "list"] as const,
  team: (teamId: string) => [...queryKeyRoots.teams, teamId] as const,
  teamChats: (teamId: string) => [...queryKeyRoots.teams, teamId, "chats"] as const,
  teamChat: (teamId: string, chatId: string) =>
    [...queryKeyRoots.teams, teamId, "chats", chatId] as const,
};
