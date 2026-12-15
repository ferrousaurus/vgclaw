import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
// Type-only import: the server auth object augments the client types without
// pulling the server bundle into client code.
import type { auth } from "#vgclaw/lib/auth.ts";

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>()],
});
