"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { env } from "./env";
import { LOCALE_COOKIE_MAX_AGE, localeCookieDomain } from "./locale-cookie";

/** Sprachumschalter (Kopfzeile): setzt das Cookie für beide Domains und lädt die Ansicht neu. */
export async function setLocaleAction(formData: FormData) {
  const locale = formData.get("locale");
  if (!isLocale(locale)) return;
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
    httpOnly: true,
    secure: new URL(env.APP_URL).protocol === "https:",
    // Wie das Anmelde-Cookie (COOKIE_DOMAIN), sonst aus den beiden Adressen abgeleitet
    domain: env.COOKIE_DOMAIN || localeCookieDomain(env.APP_URL, env.MARKETING_URL),
  });
  refresh();
}
