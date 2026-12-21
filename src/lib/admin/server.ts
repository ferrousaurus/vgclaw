import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getAccountAccess } from "#vgclaw/lib/account-access.ts";
import {
  approvedAdmin,
  getUserChatCapsForCaller,
  setUserChatCapsForCaller,
  type AdminChatCapsStore,
} from "#vgclaw/lib/admin/chat-caps.ts";
import db from "#vgclaw/lib/db/client.ts";
import { account, user, userChatCaps } from "#vgclaw/lib/db/schema.ts";

/** Admin-only gate: unauthenticated or non-admin callers get "forbidden". */
async function requireAdmin() {
  const access = await getAccountAccess(getRequestHeaders());
  return approvedAdmin(access);
}

export const getAccountStatus = createServerFn({ method: "GET" }).handler(async () => {
  const access = await getAccountAccess(getRequestHeaders());

  if (access === null) {
    return { status: "unauthenticated" } as const;
  }

  if (!access.approved) {
    return {
      status: "pending",
      isAdmin: false,
      discordUsername: access.discordUsername,
    } as const;
  }

  return {
    status: "approved",
    isAdmin: access.isAdmin,
    discordUsername: access.discordUsername,
  } as const;
});

export const listPendingUsers = createServerFn({ method: "GET" }).handler(async () => {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" } as const;
  }

  const users = await db
    .select({ id: user.id, name: user.name, discordUsername: user.discordUsername })
    .from(user)
    .where(eq(user.approved, false))
    .orderBy(asc(user.createdAt), asc(user.id));

  return { status: "ok", users } as const;
});

export const approveUser = createServerFn({ method: "POST" })
  .validator(z.object({ userId: z.string() }))
  .handler(async ({ data }) => {
    if ((await requireAdmin()) === null) {
      return { status: "forbidden" } as const;
    }

    const [updated] = await db
      .update(user)
      .set({ approved: true })
      .where(eq(user.id, data.userId))
      .returning({ id: user.id });

    if (updated === undefined) {
      return { status: "not_found" } as const;
    }

    return { status: "ok" } as const;
  });

export const promoteUser = createServerFn({ method: "POST" })
  .validator(z.object({ discordUsername: z.string() }))
  .handler(async ({ data }) => {
    if ((await requireAdmin()) === null) {
      return { status: "forbidden" } as const;
    }

    const username = data.discordUsername.trim().toLowerCase();

    if (username.length === 0) {
      return { status: "not_found" } as const;
    }

    // Match on the stored Discord provider username (case-insensitive, exact).
    // Joining on the discord account row excludes any future non-Discord
    // account, and a null discordUsername can never match. More than one
    // distinct account is never promoted — that is ambiguous.
    const matches = await db
      .selectDistinct({ id: user.id })
      .from(user)
      .innerJoin(account, eq(account.userId, user.id))
      .where(
        sql`${account.providerId} = 'discord' and lower(${user.discordUsername}) = ${username}`,
      );

    if (matches.length > 1) {
      return { status: "ambiguous" } as const;
    }

    const [match] = matches;

    if (match === undefined) {
      return { status: "not_found" } as const;
    }

    // Promotion grants admin and also approves the account. Demotion is not
    // needed; promoting an existing admin is a harmless no-op.
    await db.update(user).set({ isAdmin: true, approved: true }).where(eq(user.id, match.id));

    return { status: "ok" } as const;
  });

const adminChatCapsStore: AdminChatCapsStore = {
  // async is deliberate: the store contract requires a real Promise, and
  // async normalizes the drizzle builder's return and turns builder
  // failures into rejections.
  // eslint-disable-next-line require-await
  async findUsersByDiscordUsername(username) {
    return db
      .selectDistinct({ id: user.id, name: user.name, discordUsername: user.discordUsername })
      .from(user)
      .innerJoin(account, eq(account.userId, user.id))
      .where(
        sql`${account.providerId} = 'discord' and lower(${user.discordUsername}) = ${username}`,
      );
  },

  async findUserById(userId) {
    const [match] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId));
    return match ?? null;
  },

  async readCaps(userId) {
    const [row] = await db
      .select({
        ratePerMinute: userChatCaps.ratePerMinute,
        dailySpendCapCents: userChatCaps.dailySpendCapCents,
        maxConcurrentStreams: userChatCaps.maxConcurrentStreams,
      })
      .from(userChatCaps)
      .where(eq(userChatCaps.userId, userId));
    return row ?? null;
  },

  async writeCaps(userId, caps) {
    await db
      .insert(userChatCaps)
      .values({
        userId,
        ratePerMinute: caps.ratePerMinute,
        dailySpendCapCents: caps.dailySpendCapCents,
        maxConcurrentStreams: caps.maxConcurrentStreams,
      })
      .onConflictDoUpdate({
        target: userChatCaps.userId,
        set: {
          ratePerMinute: caps.ratePerMinute,
          dailySpendCapCents: caps.dailySpendCapCents,
          maxConcurrentStreams: caps.maxConcurrentStreams,
          updatedAt: new Date(),
        },
      });
  },
};

export const getUserChatCaps = createServerFn({ method: "GET" })
  .validator(z.object({ discordUsername: z.string() }))
  .handler(({ data }) => getUserChatCapsForCaller(requireAdmin, adminChatCapsStore, data));

export const setUserChatCaps = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string().min(1),
      ratePerMinute: z.number().int().min(1),
      dailySpendCapCents: z.number().int().min(0),
      maxConcurrentStreams: z.number().int().min(1),
    }),
  )
  .handler(({ data }) => setUserChatCapsForCaller(requireAdmin, adminChatCapsStore, data));
