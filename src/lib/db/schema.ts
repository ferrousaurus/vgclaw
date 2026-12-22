import type { UIMessage } from "@tanstack/ai";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { DEFAULT_CHAT_CAPS } from "#vgclaw/lib/chats/caps.ts";
import { battleFormats } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";

export const user = pgTable(
  "user",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text(),
    isAdmin: boolean("is_admin").notNull().default(false),
    approved: boolean("approved").notNull().default(false),
    discordUsername: text("discord_username"),
    theme: text("theme").notNull().default("emerald"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check("user_theme_check", sql`${table.theme} in ('emerald', 'red-blue')`),
    index("user_approved_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.approved} = false`),
  ],
);

export const userChatCaps = pgTable("user_chat_caps", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  ratePerMinute: integer("rate_per_minute").notNull().default(DEFAULT_CHAT_CAPS.ratePerMinute),
  dailySpendCapCents: integer("daily_spend_cap_cents")
    .notNull()
    .default(DEFAULT_CHAT_CAPS.dailySpendCapCents),
  maxConcurrentStreams: integer("max_concurrent_streams")
    .notNull()
    .default(DEFAULT_CHAT_CAPS.maxConcurrentStreams),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text().notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$onUpdate(() => new Date()),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text().primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text(),
    password: text(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("account_userId_idx").on(table.userId),
    index("account_providerId_idx").on(table.providerId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const teamBattleFormat = pgEnum("team_battle_format", battleFormats);

export const team = pgTable(
  "team",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roster: jsonb("roster").$type<Roster>().notNull(),
    name: text("name").notNull().default(""),
    description: text("description").notNull().default(""),
    battleFormat: teamBattleFormat("battle_format").notNull().default("doubles"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("team_userId_idx").on(table.userId)],
);

export const teamChat = pgTable(
  "team_chat",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New chat"),
    messages: jsonb("messages").$type<UIMessage[]>().notNull().default([]),
    revision: integer("revision").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("team_chat_teamId_updatedAt_idx").on(table.teamId, table.updatedAt)],
);

export const chatModelStatuses = ["active", "disabled", "removed"] as const;

export type ChatModelStatus = (typeof chatModelStatuses)[number];

export const chatModelStatus = pgEnum("chat_model_status", chatModelStatuses);

export const chatModel = pgTable("chat_model", {
  id: uuid("id").primaryKey().defaultRandom(),
  openrouterId: text("openrouter_id").notNull().unique(),
  displayName: text("display_name").notNull(),
  status: chatModelStatus("status").notNull().default("active"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const chatModelGrant = pgTable(
  "chat_model_grant",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    modelId: uuid("model_id")
      .notNull()
      .references(() => chatModel.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.modelId] }),
    index("chat_model_grant_modelId_idx").on(table.modelId),
  ],
);

export const chatModelSelection = pgTable("chat_model_selection", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  modelId: uuid("model_id")
    .notNull()
    .references(() => chatModel.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
