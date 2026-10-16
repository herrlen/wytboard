import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { userHasPassword } from "@wytboard/db";
import { auth } from "./auth";
import { db } from "./db";

/**
 * Sitzung immer aus der Datenbank, nicht aus dem Cookie-Cache: Nach Passwortwechsel oder
 * Zurücksetzen beendete Sitzungen sollen sofort nicht mehr gelten (Cookie-Cache: bis zu 5 Minuten).
 * Cookies aus `cookies()` statt aus dem Anfrage-Header: Rendert Next nach einer Server Action neu,
 * die die Sitzung erneuert hat (Passwort ändern), kennt nur `cookies()` das neue Sitzungs-Cookie.
 */
export const getSession = cache(async () => {
  const requestHeaders = new Headers(await headers());
  const cookieHeader = (await cookies()).toString();
  if (cookieHeader) requestHeaders.set("cookie", cookieHeader);
  else requestHeaders.delete("cookie");
  return auth.api.getSession({ headers: requestHeaders, query: { disableCookieCache: true } });
});

/** Hat die Person schon ein Passwort? Direkt aus der Datenbank, nie aus dem Cookie-Cache. */
export const hasPassword = cache(async (userId: string) => userHasPassword(db, userId));

/** Nur relative Pfade innerhalb der App als Rücksprungziel – verhindert offene Weiterleitungen. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}

/** Seite „Passwort festlegen“ mit Rücksprungziel. */
export function setPasswordPath(next?: string): string {
  const target = safeNext(next);
  return target === "/"
    ? "/passwort-festlegen"
    : `/passwort-festlegen?next=${encodeURIComponent(target)}`;
}

/**
 * Wer angemeldet ist, aber noch kein Passwort hat (Magic Link, Einladung, Google), muss erst eins
 * festlegen – serverseitig vor jeder App-Seite und jeder Server Action.
 */
export async function requirePasswordSet(userId: string, next?: string): Promise<void> {
  if (!(await hasPassword(userId))) redirect(setPasswordPath(next));
}

/** Angemeldet, egal ob mit Passwort – nur für die Seite „Passwort festlegen“ selbst. */
export async function requireSession(next?: string) {
  const session = await getSession();
  if (!session) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return session;
}

export async function requireUser(next?: string) {
  const session = await requireSession(next);
  await requirePasswordSet(session.user.id, next);
  return session.user;
}
