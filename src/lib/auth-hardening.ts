/**
 * Pinned better-auth hardening options. Kept in a pure module, separate from
 * `src/lib/auth.ts`, so the options can be unit-tested without importing the
 * database client that `auth.ts` instantiates at module load.
 */
export function buildAuthHardening(betterAuthUrl: string) {
  return {
    rateLimit: {
      // better-auth only enables rate limiting in production by default;
      // pinning it on means the dev loop (real Discord credentials, per the
      // repo AGENTS.md) gets the same protection as a prod build.
      enabled: true,
      // Pin the documented defaults so a library upgrade cannot silently
      // change the global limits.
      window: 10,
      max: 100,
      // The deployment is a single srvx process (package.json "start"), so
      // in-memory state is enough; Redis would only add state that nothing
      // reads today.
      storage: "memory" as const,
      customRules: {
        // Give the OAuth callback path a tighter budget than the global
        // default: 5 per 60 s tolerates normal sign-in retries without
        // permitting callback hammering.
        "/api/auth/callback/discord": { window: 60, max: 5 },
      },
    },
    // better-auth already auto-trusts `baseURL`; pinning it documents the
    // intent and survives upgrades.
    trustedOrigins: [betterAuthUrl],
    advanced: {
      // Reproduce better-auth's HTTPS check explicitly: secure cookies for an
      // https app origin, but keep http://localhost dev sign-in usable.
      useSecureCookies: betterAuthUrl.startsWith("https://"),
      // Pin the documented default cookie attribute.
      defaultCookieAttributes: { sameSite: "lax" as const },
    },
  };
}
