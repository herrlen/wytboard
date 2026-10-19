"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { emailSchema, passwordLoginSchema } from "@wytboard/shared";
import { FormError } from "@/components/form-error";
import { PasswordInput } from "@/components/password-input";
import { useT } from "@/i18n/client";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { continueTo } from "@/lib/navigate";
import { useHydrated } from "@/lib/use-hydrated";
import { ui } from "@/components/ui";

type State = "idle" | "signingIn" | "sending" | "sent";

interface LoginError {
  text: string;
  /** Anmeldedaten abgelehnt → Knopf „Anmeldelink an diese Adresse senden“ */
  credentials: boolean;
  /** Zählt jeden Fehlversuch: die Meldung erscheint sichtbar neu, auch bei gleichem Text */
  attempt: number;
}

/**
 * Anmelden mit E-Mail und Passwort; Anmeldelink und Google bleiben als Alternative, darunter der
 * Weg zur Registrierung (mit Rücksprungziel, z. B. einer Einladung).
 * Fehlermeldungen verraten nie, ob es eine Adresse gibt.
 * Felder unkontrolliert: Was vor der Hydrierung getippt wurde, bleibt stehen.
 */
export function LoginForm({ next, googleEnabled }: { next: string; googleEnabled: boolean }) {
  const t = useT();
  const router = useRouter();
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  const [sentTo, setSentTo] = useState("");
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<LoginError | null>(null);

  function showError(text: string, credentials = false) {
    setError((prev) => ({ text, credentials, attempt: (prev?.attempt ?? 0) + 1 }));
  }

  function field(name: "email" | "password"): HTMLInputElement | null {
    const el = formRef.current?.elements.namedItem(name);
    return el instanceof HTMLInputElement ? el : null;
  }

  async function onSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = passwordLoginSchema.safeParse({
      email: data.get("email"),
      password: data.get("password"),
    });
    if (!parsed.success) {
      const emailIssue = parsed.error.issues.some((i) => i.path[0] === "email");
      return showError(
        emailIssue ? t("login.errorEmail") : t("login.errorCredentials"),
        !emailIssue,
      );
    }
    setState("signingIn");
    const { error: apiError } = await authClient.signIn.email({
      email: parsed.data.email,
      password: parsed.data.password,
      // Ziel nach dem Anmeldelink, den der Server einem Konto ohne Passwort schickt
      callbackURL: next,
    });
    if (apiError) {
      setState("idle");
      // Das abgelehnte Passwort bleibt nicht stehen
      const password = field("password");
      if (password) password.value = "";
      if (apiError.status === 401) return showError(t("login.errorCredentials"), true);
      return showError(
        apiError.status === 429 ? t("login.errorRateLimit") : t("login.errorGeneric"),
      );
    }
    trackEvent("Account", "Login", "password");
    continueTo(next, router.replace);
  }

  async function onMagicLink() {
    const parsed = emailSchema.safeParse(field("email")?.value ?? "");
    if (!parsed.success) return showError(t("login.errorEmail"));
    setError(null);
    setState("sending");
    const { error: apiError } = await authClient.signIn.magicLink({
      email: parsed.data,
      callbackURL: next,
      errorCallbackURL: `/login?error=link&next=${encodeURIComponent(next)}`,
    });
    if (apiError) {
      setState("idle");
      return showError(
        apiError.status === 429 ? t("login.errorRateLimit") : t("login.errorGeneric"),
      );
    }
    setSentTo(parsed.data);
    setState("sent");
  }

  if (state === "sent") {
    return (
      <div className="mt-6" role="status">
        <h2 className="font-semibold">{t("login.sentTitle")}</h2>
        <p className="mt-2 text-sm text-text-muted">{t("login.sentText", { email: sentTo })}</p>
        <button type="button" className={`mt-4 ${ui.buttonGhost}`} onClick={() => setState("idle")}>
          {t("login.otherEmail")}
        </button>
      </div>
    );
  }

  const busy = !hydrated || state === "signingIn" || state === "sending";
  return (
    <div className="mt-6 flex flex-col gap-4">
      {/* method="post": Selbst ein natives Absenden (vor der Hydrierung) legt das Passwort nie in die URL. */}
      <form
        ref={formRef}
        method="post"
        className="flex flex-col gap-3"
        onSubmit={onSignIn}
        noValidate
      >
        <div className="flex flex-col gap-1">
          <label className={ui.label} htmlFor="email">
            {t("login.emailLabel")}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            defaultValue={sentTo}
            className={ui.input}
          />
        </div>
        <PasswordInput
          id="password"
          name="password"
          label={t("login.passwordLabel")}
          autoComplete="current-password"
        />
        <Link
          href="/passwort-vergessen"
          onClick={(event) => {
            // Getippte Adresse mitnehmen
            const email = field("email")?.value.trim();
            if (!email) return;
            event.preventDefault();
            router.push(`/passwort-vergessen?email=${encodeURIComponent(email)}`);
          }}
          className="self-start rounded-ui text-sm text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t("login.forgot")}
        </Link>
        {error ? (
          <div className="flex flex-col gap-2">
            <FormError attempt={error.attempt} focus>
              {error.text}
            </FormError>
            {error.credentials ? (
              <button
                type="button"
                className={ui.buttonSecondary}
                disabled={busy}
                onClick={onMagicLink}
              >
                {state === "sending" ? t("login.sending") : t("login.sendLinkToAddress")}
              </button>
            ) : null}
          </div>
        ) : null}
        <button type="submit" className={ui.button} disabled={busy}>
          {state === "signingIn" ? t("login.signingIn") : t("login.signIn")}
        </button>
      </form>

      <p className="text-center text-xs text-text-muted">{t("login.or")}</p>
      <div className="flex flex-col gap-2">
        <button type="button" className={ui.buttonSecondary} disabled={busy} onClick={onMagicLink}>
          {state === "sending" ? t("login.sending") : t("login.submit")}
        </button>
        {googleEnabled ? (
          <button
            type="button"
            className={ui.buttonSecondary}
            disabled={busy}
            onClick={() =>
              authClient.signIn.social({
                provider: "google",
                callbackURL: next,
                // Fehler (z. B. Freemail-Konto bei Google, ADR-007) zurück auf die Anmeldeseite
                errorCallbackURL:
                  next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`,
              })
            }
          >
            {t("login.google")}
          </button>
        ) : null}
      </div>
      <p className="mt-2 border-t border-border pt-4 text-center text-sm text-text-muted">
        {t("login.noAccount")}{" "}
        <Link
          href={next === "/" ? "/registrieren" : `/registrieren?next=${encodeURIComponent(next)}`}
          className="rounded-ui font-medium text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t("login.register")}
        </Link>
      </p>
    </div>
  );
}
