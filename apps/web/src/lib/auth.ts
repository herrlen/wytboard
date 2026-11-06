import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";
import { schema } from "@wytboard/db";
import { TECH_LIMITS } from "@wytboard/shared";
import { translator } from "@/i18n";
import { getRequestLocale, getRequestT } from "@/i18n/server";
import { db } from "./db";
import { env } from "./env";
import { runAfterResponse } from "./after-response";
import { buttonMail, sendMail } from "./mail";
import { handleMagicLinkRequest } from "./magic-link-request";
import { handleFailedPasswordLogin, hasCredentialPassword } from "./no-password-link";
import { withoutOAuthTokens } from "./oauth-tokens";
import { passwordHasher, rehashIfNeeded } from "./password-hash";
import { addressKey, allow } from "./rate-limit";
import { allowsNewAccount, COMPANY_EMAIL_REQUIRED } from "./company-email";
import { registration } from "./registration-plugin";
import { safeNext, setPasswordPath } from "./safe-next";
import { MCP_RESOURCE } from "./mcp-resource";
import { sanitizeClientName } from "./oauth-client-trust";
import { hashToken } from "./tokens";

// Lokal (Dev-Server) und in E2E-Tests teilen sich alle Anfragen eine IP – dort ohne Limits.
const rateLimited = env.NODE_ENV === "production" && env.RATE_LIMITS === "on";
const MAGIC_LINK_MINUTES = 15;
const WINDOW = TECH_LIMITS.authAttemptWindowMs;

/** Zähler je E-Mail-Adresse für Better-Auth-Pfade (zusätzlich zum IP-Limit von Better Auth). */
const PER_EMAIL_LIMITS: Record<
  string,
  {
    prefix: string;
    max: number;
    message: "auth.tooManyRequests" | "auth.tooManyAttempts" | "auth.tooManyRegistrations";
  }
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
  // Registrierungen schicken Mails an die angegebene Adresse – gleicher Schutz wie oben.
  "/register": {
    prefix: "register",
    max: TECH_LIMITS.registrationsPerEmail,
    message: "auth.tooManyRegistrations",
  },
};

/**
 * Markiert den Versand eines Anmeldelinks, den der Server nach einer fehlgeschlagenen
 * Passwort-Anmeldung selbst auslöst (Konto ohne Passwort) – dann mit eigenem Mailtext.
 * Bewusst kein Feld im Request: Von außen lässt sich dieser Text nicht anfordern.
 */
const noPasswordLinkMail = new AsyncLocalStorage<true>();

/** Anmeldelink, der über „Passwort festlegen“ führt (eigener Mailtext, siehe sendMagicLink). */
async function sendNoPasswordLink(email: string, next: string, headers: Headers): Promise<void> {
  await noPasswordLinkMail.run(true, () =>
    auth.api.signInMagicLink({
      body: {
        email,
        callbackURL: setPasswordPath(next),
        errorCallbackURL: `/login?error=link&next=${encodeURIComponent(next)}`,
      },
      headers,
    }),
  );
}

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
    // Client-IP fürs Rate-Limit: X-Forwarded-For von rechts, bekannte Proxys übersprungen
    // (TRUSTED_PROXIES, Annahme zu mittwald in packages/shared/src/env.ts). Ohne diese Angabe
    // verwirft Better Auth Ketten mit mehreren Einträgen und alle teilen sich einen Zähler.
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"], trustedProxies: env.TRUSTED_PROXIES },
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
      "/register": { window: 60, max: TECH_LIMITS.registrationsPerIpPerMinute },
      "/register/confirm": { window: 60, max: 10 },
      // OAuth für claude.ai-Connectoren (ADR-008): Registrierung ist offen, also eng begrenzt
      "/oauth2/register": { window: 60, max: 10 },
      "/oauth2/token": { window: 60, max: 30 },
    },
  },
  emailAndPassword: {
    enabled: true,
    // Better Auths Registrierung bleibt aus: Konten entstehen nur mit bestätigter Adresse – über
    // die eigene Registrierung mit Bestätigungslink (registration-plugin.ts, ADR-005) oder Google.
    // Der Anmeldelink legt keine Konten an (disableSignUp im Plugin). Ohne Passwort angelegte
    // Konten (Google, ältere Anmeldelink-Konten) legen es danach fest.
    disableSignUp: true,
    // Argon2id statt Better Auths scrypt (32 MiB); alte scrypt-Hashes gelten weiter und werden
    // bei der nächsten Anmeldung ersetzt (after-Hook unten, password-hash.ts)
    password: passwordHasher,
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
      if (ctx.path === "/oauth2/register") {
        // Offene Registrierung: Der Name ist frei gewählt. Ohne Steuer- und Richtungszeichen und
        // gekürzt, damit er den Weiterleitungs-Host auf der Zustimmungsseite nicht verdrängt.
        const body: unknown = ctx.body;
        if (body && typeof body === "object" && "client_name" in body) {
          return {
            context: { body: { ...body, client_name: sanitizeClientName(body.client_name) } },
          };
        }
        return;
      }
      const limit = PER_EMAIL_LIMITS[ctx.path];
      if (!limit || !rateLimited) return;
      const email = String(ctx.body?.email ?? "");
      if (!allow(addressKey(limit.prefix, email), limit.max, WINDOW)) {
        const t = await getRequestT();
        throw new APIError("TOO_MANY_REQUESTS", { message: t(limit.message) });
      }
    }),
    /*
     * Passwort-Anmeldung fehlgeschlagen (falsches Passwort, unbekannte Adresse oder Konto ohne
     * Passwort – Better Auth antwortet überall mit derselben 401). Als Hook statt eigenem Endpunkt:
     * Better Auths `/sign-in/email` mit Cookies, IP- und Adress-Limits und Zeitausgleich bleibt
     * unverändert, die Antwort auch; hier kommt nur eine Nebenwirkung nach der Antwort dazu.
     */
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const returned = ctx.context.returned;
      const signedIn = ctx.context.newSession?.user.id;
      const password = ctx.body?.password;
      if (signedIn && typeof password === "string") {
        // Erfolgreich angemeldet: alten scrypt-Hash durch Argon2id ersetzen (SECURITY.md)
        const adapter = ctx.context.internalAdapter;
        runAfterResponse(async () => {
          await rehashIfNeeded(signedIn, password, {
            currentHash: async (userId) =>
              (await adapter.findAccounts(userId)).find(
                (a) => a.providerId === "credential" && a.accountId === userId,
              )?.password,
            updateHash: async (userId, hash) => {
              await adapter.updatePassword(userId, hash);
            },
          });
        }, "[auth] Passwort-Hash nicht erneuert");
        return;
      }
      if (!isAPIError(returned) || returned.statusCode !== 401) return;
      const email = ctx.body?.email;
      const next = safeNext(typeof ctx.body?.callbackURL === "string" ? ctx.body.callbackURL : "/");
      const headers = new Headers(ctx.headers);
      const adapter = ctx.context.internalAdapter;
      runAfterResponse(async () => {
        await handleFailedPasswordLogin(email, {
          findAccount: async (address) => {
            const found = await adapter.findUserByEmail(address, { includeAccounts: true });
            if (!found) return null;
            return {
              userId: found.user.id,
              hasPassword: hasCredentialPassword(found.user.id, found.accounts),
            };
          },
          allow,
          sendLink: (address) => sendNoPasswordLink(address, next, headers),
        });
      }, "[auth] Anmeldelink für Konto ohne Passwort nicht versandt");
    }),
  },
  databaseHooks: {
    // Google-Tokens nicht speichern – wytboard braucht sie nach der Anmeldung nicht
    account: {
      create: { before: async (account) => ({ data: withoutOAuthTokens(account) }) },
      update: { before: async (account) => ({ data: withoutOAuthTokens(account) }) },
    },
    user: {
      create: {
        before: async (user) => {
          // Harte Grenze für jeden Weg zu einem neuen Konto (Registrierung, Google, künftige):
          // nur Firmen-Adressen, Ausnahmen aus der Env (ADR-007). Bestehende Konten betrifft das
          // nicht. Bei Google leitet Better Auth mit `?error=COMPANY_EMAIL_REQUIRED` zurück.
          if (!allowsNewAccount(user.email)) {
            const t = await getRequestT();
            throw new APIError("FORBIDDEN", {
              code: COMPANY_EMAIL_REQUIRED,
              message: t("auth.companyEmailRequired"),
            });
          }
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
      // Der Anmeldelink meldet nur an (ADR-005, Nachtrag 19.10.): Konten entstehen über die
      // Registrierung, Google oder Einladung + Registrierung. Ohne Konto leitet der Link mit
      // Fehler zurück – ankommen kann er nur, wenn das Konto inzwischen gelöscht wurde.
      disableSignUp: true,
      sendMagicLink: async ({ email, url }, ctx) => {
        // Sprache der Person, die den Link anfordert (Cookie der Anfrage) – vor der Antwort gelesen
        const lang = await getRequestLocale();
        const t = translator(lang);
        const mail = noPasswordLinkMail.getStore() ? "auth.noPasswordMail" : "auth.mail";
        const sendLink = () =>
          sendMail({
            to: email,
            subject: t(`${mail}.subject` as const),
            ...buttonMail({
              heading: t(`${mail}.heading` as const),
              intro: t(`${mail}.intro` as const, { minutes: MAGIC_LINK_MINUTES }),
              button: t(`${mail}.button` as const),
              url,
              outro: t(`${mail}.outro` as const),
              lang,
            }),
          });
        // Vom Server selbst ausgelöst (Konto ohne Passwort, läuft schon nach der Antwort)
        if (noPasswordLinkMail.getStore() || !ctx) return sendLink();
        const adapter = ctx.context.internalAdapter;
        const callbackURL = ctx.body?.callbackURL;
        const next = safeNext(typeof callbackURL === "string" ? callbackURL : "/");
        // Konto vorhanden? Erst nach der Antwort entscheiden – Antwort und Laufzeit verraten nichts.
        runAfterResponse(async () => {
          await handleMagicLinkRequest(email, next, env.APP_URL, {
            accountExists: async (address) => (await adapter.findUserByEmail(address)) !== null,
            allow,
            sendLink,
            sendNoAccountMail: (to, registerUrl) =>
              sendMail({
                to,
                subject: t("auth.noAccountMail.subject"),
                ...buttonMail({
                  heading: t("auth.noAccountMail.heading"),
                  intro: t("auth.noAccountMail.intro"),
                  button: t("auth.noAccountMail.button"),
                  url: registerUrl,
                  outro: t("auth.noAccountMail.outro"),
                  lang,
                }),
              }),
          });
        }, "[auth] Anmeldelink nicht versandt");
      },
    }),
    registration(),
    // OAuth 2.1 für claude.ai-/Claude-Desktop-Connectoren (ADR-008): dynamische Registrierung,
    // PKCE, Anmeldung wie immer, Zustimmungsseite mit Workspace-Wahl. Access-Tokens sind
    // undurchsichtig und liegen nur als SHA-256-Hash vor – /mcp prüft sie mit einer Abfrage,
    // Trennen wirkt sofort. Audience: nur Tokens für MCP_RESOURCE gelten.
    oauthProvider({
      loginPage: "/login",
      consentPage: "/oauth/consent",
      disableJwtPlugin: true,
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      scopes: ["openid", "profile", "email", "offline_access"],
      resources: [MCP_RESOURCE],
      clientRegistrationDefaultResources: [MCP_RESOURCE],
      storeTokens: { hash: (token: string) => hashToken(token) },
    }),
    nextCookies(), // muss das letzte Plugin sein
  ],
});

export type Session = typeof auth.$Infer.Session;
