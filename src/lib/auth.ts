import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { ENV } from "varlock/env";
import { buildAuthHardening } from "#vgclaw/lib/auth-hardening.ts";
import db from "#vgclaw/lib/db/client.ts";
import { account, session, user, verification } from "#vgclaw/lib/db/schema.ts";

export const auth = betterAuth({
  baseURL: ENV.BETTER_AUTH_URL,
  secret: ENV.BETTER_AUTH_SECRET,
  ...buildAuthHardening(ENV.BETTER_AUTH_URL),
  hooks: {
    // async is deliberate: the security block below throws, and async
    // surfaces that throw as a rejected promise, which is what
    // better-auth's middleware runner expects.
    before: createAuthMiddleware(
      // eslint-disable-next-line require-await
      async (ctx) => {
        // discordUsername must stay input-enabled so the trusted Discord
        // mapProfileToUser path can write it (better-auth filters input:false
        // fields out of provider-profile mapping). Block any client request
        // body that tries to set it directly, e.g. POST /update-user or
        // /sign-up/email, so users cannot impersonate another member's handle
        // for admin promotion. Provider profile data is not sent in ctx.body.
        const body: unknown = ctx.body;
        if (
          typeof body === "object" &&
          body !== null &&
          !Array.isArray(body) &&
          Object.hasOwn(body, "discordUsername")
        ) {
          throw new APIError("BAD_REQUEST", {
            message: "discordUsername cannot be set by client requests",
          });
        }
      },
    ),
  },
  socialProviders: {
    discord: {
      clientId: ENV.DISCORD_CLIENT_ID,
      clientSecret: ENV.DISCORD_CLIENT_SECRET,
      // Store the Discord handle (profile.username), not the display/global name.
      mapProfileToUser: (profile) => ({
        discordUsername: profile.username,
      }),
      // Refresh name/image/discordUsername on every sign-in so a renamed
      // Discord handle stays current for promotion lookups.
      overrideUserInfoOnSignIn: true,
    },
  },
  user: {
    additionalFields: {
      isAdmin: { type: "boolean", defaultValue: false, input: false },
      approved: { type: "boolean", defaultValue: false, input: false },
      discordUsername: { type: "string", required: false },
    },
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification },
  }),
});
