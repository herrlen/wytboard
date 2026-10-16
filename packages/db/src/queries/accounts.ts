import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "../client.js";
import { account } from "../schema/index.js";

/**
 * Hat die Person ein Passwort (Better-Auth-Konto „credential“ mit Hash)?
 * Personenbezogen statt workspacebezogen: Das Passwort gehört dem Nutzer, nicht einem Workspace.
 * Better Auth erkennt das Passwort-Konto an `accountId = userId` – genauso hier.
 */
export async function userHasPassword(db: Database, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: account.id })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.accountId, userId),
        eq(account.providerId, "credential"),
        isNotNull(account.password),
      ),
    )
    .limit(1);
  return row !== undefined;
}
