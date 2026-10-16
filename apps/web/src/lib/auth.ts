import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { schema } from "@wytboard/db";
import { TECH_LIMITS } from "@wytboard/shared";
import { getRequestLocale, getRequestT } from "@/i18n/server";
import { db } from "./db";
import { env } from "./env";
import { buttonMail, sendMail } from "./mail";
import { allow } from "./rate-limit";

// Lokal (Dev-Server) und in E2E-Tests teilen sich alle Anfragen eine IP – dort ohne Limits.
const rateLimited = env.NODE_ENV === "production" && env.RATE_LIMITS === "on";
const MAGIC_LINK_MINUTES = 15;
const WINDOW = TECH_LIMITS.authAttemptWindowMs;

/** Zähler je E-Mail-Adresse für Better-Auth-Pfade (zusätzlich zum IP-Limit von Better Auth). */
const PER_EMAIL_LIMITS: Record<
  string,
  { prefix: string; max: number; message: "auth.tooManyRequests" | "auth.tooManyAttempts" }
> = {
  // Pro Adresse höchstens 5 Links in 15 Minuten – schützt fremde Postfächer vor Mail-Bombing.
  "/sign-in/magic-link": { prefix: "magic", max: 5, message: "auth.tooManyRequests" },
  // Passwort-Raten gegen eine Adresse bremsen (Credential Stuffing über viele IPs).
  "/sign-in/email": {
    prefix: "pw-login",
    max: TECH_LIMITS.passwordLoginsPerEmail,
    message: "auth.tooManyAttempts",
  },
  "/request-password-reset": {
    prefix: "pw-reset",
    max: TECH_LIMITS.passwordResetMailsPerEmail,
    message: "auth.tooManyRequests",
  },
};

/** Link zum Zurücksetzen: Token im Fragment – es erreicht nie einen Server-Log oder Referer. */
export function resetPasswordUrl(token: string): string {
  return `${env.APP_URL}/passwort-neu#token=${encodeURIComponent(token)}`;
}

export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  baseURL: env.APP_URL,
  secret: env.AUTH_SECRET,
  trustedOrigins: [env.APP_URL, env.MARKETING_URL],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  advanced: {
    // Cookie auf .wytboard.com, damit Marketing-Site und App dieselbe Anmeldung sehen.
    crossSubDomainCookies: env.COOKIE_DOMAIN
      ? { enabled: true, domain: env.COOKIE_DOMAIN }
      : { enabled: false },
  },
  rateLimit: {
    enabled: rateLimited,
    window: 60,
    max: 100,
    // Je IP; die Zähler je Adresse stehen im before-Hook.
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/request-password-reset": { window: 60, max: 5 },
      "/reset-password": { window: 60, max: 10 },
    },
  },
  emailAndPassword: {
    enabled: true,
    // Konten entstehen nur über Magic Link, Einladung oder Google – die E-Mail ist damit bestätigt.
    // Das Passwort kommt danach dazu (Seite „Passwort festlegen“).
    disableSignUp: true,
    minPasswordLength: TECH_LIMITS.passwordMinLength,
    maxPasswordLength: TECH_LIMITS.passwordMaxLength,
    resetPasswordTokenExpiresIn: TECH_LIMITS.passwordResetTtlMinutes * 60,
    // Nach dem Zurücksetzen sind alle Sitzungen ungültig (auch eine gestohlene).
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, token }) => {
      const t = await getRequestT();
      await sendMail({
        to: user.email,
        subject: t("auth.resetMail.subject"),
        ...buttonMail({
          heading: t("auth.resetMail.heading"),
          intro: t("auth.resetMail.intro", { minutes: TECH_LIMITS.passwordResetTtlMinutes }),
          button: t("auth.resetMail.button"),
          url: resetPasswordUrl(token),
          outro: t("auth.resetMail.outro"),
          lang: await getRequestLocale(),
        }),
      });
    },
  },
  // Reset-Token nur als Hash in der Datenbank (wie Magic Links); ein DB-Leck öffnet keine Konten.
  verification: {
    storeIdentifier: { default: "plain", overrides: { "reset-password:": "hashed" } },
  },
  // Sonst könnten Nutzer beliebige Avatar-URLs (Tracking) und Namen setzen.
  disabledPaths: ["/update-user"],
  socialProviders: googleEnabled
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID as string,
          clientSecret: env.GOOGLE_CLIENT_SECRET as string,
        },
      }
    : {},
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const limit = PER_EMAIL_LIMITS[ctx.path];
      if (!limit || !rateLimited) return;
      const email = String(ctx.body?.email ?? "")
        .trim()
        .toLowerCase();
      if (!allow(`${limit.prefix}:${email}`, limit.max, WINDOW)) {
        const t = await getRequestT();
        throw new APIError("TOO_MANY_REQUESTS", { message: t(limit.message) });
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const email = user.email.toLowerCase();
          const name = user.name?.trim() || email.split("@")[0] || email;
          return { data: { ...user, email, name } };
        },
      },
    },
  },
  plugins: [
    magicLink({
      expiresIn: MAGIC_LINK_MINUTES * 60,
      storeToken: "hashed",
      sendMagicLink: async ({ email, url }) => {
        // Sprache der Person, die den Link anfordert (Cookie der Anfrage)
        const t = await getRequestT();
        await sendMail({
          to: email,
          subject: t("auth.mail.subject"),
          ...buttonMail({
            heading: t("auth.mail.heading"),
            intro: t("auth.mail.intro"),
            button: t("auth.mail.button"),
            url,
            outro: t("auth.mail.outro"),
            lang: await getRequestLocale(),
          }),
        });
      },
    }),
    nextCookies(), // muss das letzte Plugin sein
  ],
});

export type Session = typeof auth.$Infer.Session;
