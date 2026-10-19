import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, formCsrfMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import {
  consumePendingRegistration,
  deleteExpiredPendingRegistrations,
  findPendingRegistration,
  recordFailedRegistrationAttempt,
  savePendingRegistration,
} from "@wytboard/db";
import { confirmRegistrationSchema, registerSchema, TECH_LIMITS } from "@wytboard/shared";
import { translator } from "@/i18n";
import { getRequestLocale } from "@/i18n/server";
import { runAfterResponse } from "./after-response";
import { db } from "./db";
import { env } from "./env";
import { buttonMail, sendMail } from "./mail";
import { allowsNewAccount, COMPANY_EMAIL_REQUIRED } from "./company-email";
import { allow } from "./rate-limit";
import { checkRegistrationConfirmation, handleRegistration } from "./registration";
import { safeNext } from "./safe-next";
import { hashToken, newToken } from "./tokens";

/** Rohform der Bodies: nur Typ und Obergrenze, die Regeln prüft das gemeinsame Zod-Schema. */
const registerBody = z.object({
  name: z.string().max(500),
  email: z.string().max(500),
  password: z.string().max(1000),
  callbackURL: z.string().max(2048).optional(),
});
const confirmBody = z.object({ token: z.string().max(500), password: z.string().max(1000) });

/** Feld des ersten Fehlers – die Oberfläche zeigt die passende Meldung. */
function invalidField(issues: ReadonlyArray<{ path: PropertyKey[] }>): string {
  const field = String(issues[0]?.path[0] ?? "");
  return ["name", "email", "password"].includes(field) ? field.toUpperCase() : "INVALID";
}

/**
 * Registrierung mit Bestätigungslink als Better-Auth-Plugin (ADR-005): So gelten IP-Limit,
 * Origin-/CSRF-Prüfung, Passwort-Hasher, Datenbank-Hooks (Normalisierung) und Sitzungs-Cookie
 * genau wie bei Better Auths eigener Anmeldung. Better Auths `/sign-up/email` bleibt gesperrt
 * (`disableSignUp`) – es legt Konten ohne bestätigte Adresse an.
 */
export function registration(): BetterAuthPlugin {
  return {
    id: "wytboard-registration",
    endpoints: {
      register: createAuthEndpoint(
        "/register",
        { method: "POST", body: registerBody, use: [formCsrfMiddleware] },
        async (ctx) => {
          const parsed = registerSchema.safeParse(ctx.body);
          if (!parsed.success) {
            throw new APIError("BAD_REQUEST", { code: invalidField(parsed.error.issues) });
          }
          // Nur Firmen-Adressen (ADR-007) – verrät nichts über vorhandene Konten, nur die Domain
          if (!allowsNewAccount(parsed.data.email)) {
            throw new APIError("BAD_REQUEST", { code: COMPANY_EMAIL_REQUIRED });
          }
          const next = safeNext(ctx.body.callbackURL);
          // Sprache der Person, die sich registriert – vor der Antwort gelesen
          const lang = await getRequestLocale();
          const t = translator(lang);
          const auth = ctx.context;
          runAfterResponse(async () => {
            await handleRegistration({ ...parsed.data, next }, env.APP_URL, {
              accountExists: async (email) =>
                (await auth.internalAdapter.findUserByEmail(email)) !== null,
              hashPassword: (password) => auth.password.hash(password),
              newToken,
              hashToken,
              savePending: (row) => savePendingRegistration(db, row),
              deleteExpired: () => deleteExpiredPendingRegistrations(db),
              allow,
              sendConfirmMail: (to, url) =>
                sendMail({
                  to,
                  subject: t("auth.registerMail.subject"),
                  ...buttonMail({
                    heading: t("auth.registerMail.heading"),
                    intro: t("auth.registerMail.intro", {
                      hours: TECH_LIMITS.registrationTtlHours,
                    }),
                    button: t("auth.registerMail.button"),
                    url,
                    outro: t("auth.registerMail.outro"),
                    lang,
                  }),
                }),
              sendExistingMail: (to) =>
                sendMail({
                  to,
                  subject: t("auth.existingMail.subject"),
                  ...buttonMail({
                    heading: t("auth.existingMail.heading"),
                    intro: t("auth.existingMail.intro"),
                    button: t("auth.existingMail.button"),
                    url: `${env.APP_URL}/login`,
                    link: {
                      label: t("auth.existingMail.reset"),
                      url: `${env.APP_URL}/passwort-vergessen`,
                    },
                    outro: t("auth.existingMail.outro"),
                    lang,
                  }),
                }),
            });
          }, "[auth] Registrierung nicht verarbeitet");
          // Immer dieselbe Antwort – egal, ob es die Adresse schon gibt (keine Aufzählung).
          return ctx.json({ status: true });
        },
      ),
      confirmRegistration: createAuthEndpoint(
        "/register/confirm",
        { method: "POST", body: confirmBody, use: [formCsrfMiddleware] },
        async (ctx) => {
          const parsed = confirmRegistrationSchema.safeParse(ctx.body);
          if (!parsed.success) throw new APIError("BAD_REQUEST", { code: "INVALID_LINK" });
          // Abgelaufene Registrierungen auch hier wegräumen (es gibt keinen Wartungsjob)
          await deleteExpiredPendingRegistrations(db);
          const adapter = ctx.context.internalAdapter;
          const result = await checkRegistrationConfirmation(
            parsed.data.token,
            parsed.data.password,
            {
              findPending: (tokenHash) => findPendingRegistration(db, tokenHash),
              hashToken,
              hashPassword: (password) => ctx.context.password.hash(password),
              verifyPassword: (hash, password) => ctx.context.password.verify({ hash, password }),
              recordFailure: (id) => recordFailedRegistrationAttempt(db, id),
              consume: (id) => consumePendingRegistration(db, id),
              accountExists: async (email) => (await adapter.findUserByEmail(email)) !== null,
            },
          );
          if (!result.ok) {
            const status =
              result.error === "WRONG_PASSWORD"
                ? "UNAUTHORIZED"
                : result.error === "ACCOUNT_EXISTS"
                  ? "CONFLICT"
                  : "BAD_REQUEST";
            throw new APIError(status, { code: result.error });
          }
          // Wie Better Auths eigene Registrierung: Nutzer (mit Datenbank-Hooks), Passwort-Konto
          // mit dem schon gespeicherten Hash, Sitzung. Die Adresse ist durch den Link bestätigt.
          const { row } = result;
          const user = await adapter.createUser(
            { email: row.email, name: row.name, emailVerified: true },
            { method: "email-password" },
          );
          await adapter.linkAccount({
            userId: user.id,
            providerId: "credential",
            accountId: user.id,
            password: row.passwordHash,
          });
          const session = await adapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: true });
        },
      ),
    },
  };
}
