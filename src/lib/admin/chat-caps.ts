import type { AccountAccess } from "#vgclaw/lib/account-access.ts";
import {
  resolveChatCaps,
  type ChatCapsOverride,
  type UserChatCaps,
} from "#vgclaw/lib/chats/caps.ts";

/** The access fields the admin gate checks. */
export type AdminCandidate = Pick<AccountAccess, "id" | "isAdmin" | "approved">;

/** Returns the caller only when they are an approved admin. */
export function approvedAdmin(access: AdminCandidate | null): AdminCandidate | null {
  if (access === null || !access.approved || !access.isAdmin) {
    return null;
  }
  return access;
}

export type AdminGate = () => Promise<AdminCandidate | null>;

export type ChatCapsUser = {
  id: string;
  name: string;
  discordUsername: string | null;
};

/** Storage operations the cap handlers use; production binds Postgres. */
export type AdminChatCapsStore = {
  findUsersByDiscordUsername: (discordUsername: string) => Promise<ChatCapsUser[]>;
  findUserById: (userId: string) => Promise<{ id: string } | null>;
  readCaps: (userId: string) => Promise<ChatCapsOverride | null>;
  writeCaps: (userId: string, caps: UserChatCaps) => Promise<void>;
};

export type GetUserChatCapsResult =
  | { status: "forbidden" }
  | { status: "ambiguous" }
  | { status: "not_found" }
  | {
      status: "ok";
      user: ChatCapsUser;
      caps: UserChatCaps;
      isDefault: boolean;
    };

/** View a user's effective chat caps, looked up by their exact Discord handle. */
export async function getUserChatCapsForCaller(
  requireAdmin: AdminGate,
  store: AdminChatCapsStore,
  data: { discordUsername: string },
): Promise<GetUserChatCapsResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  const username = data.discordUsername.trim().toLowerCase();
  if (username.length === 0) {
    return { status: "not_found" };
  }

  // Match on the stored Discord provider username (case-insensitive, exact),
  // like promoteUser. More than one match is ambiguous.
  const matches = await store.findUsersByDiscordUsername(username);
  if (matches.length > 1) {
    return { status: "ambiguous" };
  }

  const [target] = matches;
  if (target === undefined) {
    return { status: "not_found" };
  }

  const override = await store.readCaps(target.id);
  return {
    status: "ok",
    user: target,
    caps: resolveChatCaps(override),
    isDefault: override === null,
  };
}

export type SetUserChatCapsInput = { userId: string } & UserChatCaps;

export type SetUserChatCapsResult =
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "ok" };

/** Store per-user chat caps (integer cents for money). */
export async function setUserChatCapsForCaller(
  requireAdmin: AdminGate,
  store: AdminChatCapsStore,
  data: SetUserChatCapsInput,
): Promise<SetUserChatCapsResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  const target = await store.findUserById(data.userId);
  if (target === null) {
    return { status: "not_found" };
  }

  await store.writeCaps(data.userId, {
    ratePerMinute: data.ratePerMinute,
    dailySpendCapCents: data.dailySpendCapCents,
    maxConcurrentStreams: data.maxConcurrentStreams,
  });

  return { status: "ok" };
}
