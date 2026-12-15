import { eq } from "drizzle-orm";
import { auth } from "#vgclaw/lib/auth.ts";
import db from "#vgclaw/lib/db/client.ts";
import { user } from "#vgclaw/lib/db/schema.ts";

export type AccountAccess = {
  id: string;
  isAdmin: boolean;
  approved: boolean;
  discordUsername: string | null;
};

/**
 * Resolves the caller's account access from the server session and a FRESH
 * database read. Session data alone is never trusted for authorization:
 * approval and admin grants (and revocations via future migrations) only take
 * effect when the user row is re-queried here.
 *
 * Returns null when there is no valid session or the user row is missing.
 */
export async function getAccountAccess(headers: Headers): Promise<AccountAccess | null> {
  const session = await auth.api.getSession({ headers });

  if (session?.user?.id === undefined) {
    return null;
  }

  const [row] = await db
    .select({
      id: user.id,
      isAdmin: user.isAdmin,
      approved: user.approved,
      discordUsername: user.discordUsername,
    })
    .from(user)
    .where(eq(user.id, session.user.id));

  return row ?? null;
}
