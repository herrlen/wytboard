"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { emailSchema, passwordLoginSchema } from "@wytboard/shared";
import { PasswordInput } from "@/components/password-input";
import { useT } from "@/i18n/client";
import { authClient } from "@/lib/auth-client";
import { ui } from "@/components/ui";

type State = "idle" | "signingIn" | "sending" | "sent";

/**
 * Anmelden mit E-Mail und Passwort; Anmeldelink und Google bleiben als Alternative.
 * Fehlermeldungen verraten nie, ob es eine Adresse gibt.
 */
export function LoginForm({ next, googleEnabled }: { next: string; googleEnabled: boolean }) {
  const t = useT();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSignIn(event: FormEvent) {
    event.preventDefault();
    const parsed = passwordLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const emailIssue = parsed.error.issues.some((i) => i.path[0] === "email");
      return setError(emailIssue ? t("login.errorEmail") : t("login.errorCredentials"));
    }
    setError(null);
    setState("signingIn");
    const { error: apiError } = await authClient.signIn.email({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (apiError) {
      setState("idle");
      setError(
        apiError.status === 429
          ? t("login.errorRateLimit")
          : apiError.status === 401
            ? t("login.errorCredentials")
            : t("login.errorGeneric"),
      );
      return;
    }
    router.replace(next);
  }

  async function onMagicLink() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setError(t("login.errorEmail"));
    setError(null);
    setState("sending");
    const { error: apiError } = await authClient.signIn.magicLink({
      email: parsed.data,
      callbackURL: next,
      errorCallbackURL: `/login?error=link&next=${encodeURIComponent(next)}`,
    });
    if (apiError) {
      setState("idle");
      setError(apiError.status === 429 ? t("login.errorRateLimit") : t("login.errorGeneric"));
      return;
    }
    setState("sent");
  }

  if (state === "sent") {
    return (
      <div className="mt-6" role="status">
        <h2 className="font-semibold">{t("login.sentTitle")}</h2>
        <p className="mt-2 text-sm text-text-muted">{t("login.sentText", { email })}</p>
        <button type="button" className={`mt-4 ${ui.buttonGhost}`} onClick={() => setState("idle")}>
          {t("login.otherEmail")}
        </button>
      </div>
    );
  }

  const busy = state === "signingIn" || state === "sending";
  return (
    <div className="mt-6 flex flex-col gap-4">
      <form className="flex flex-col gap-3" onSubmit={onSignIn} noValidate>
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
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={ui.input}
          />
        </div>
        <PasswordInput
          id="password"
          name="password"
          label={t("login.passwordLabel")}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Link
          href={`/passwort-vergessen${email ? `?email=${encodeURIComponent(email)}` : ""}`}
          className="self-start rounded-ui text-sm text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t("login.forgot")}
        </Link>
        {error ? (
          <p role="alert" className="text-sm text-text">
            {error}
          </p>
        ) : null}
        <button type="submit" className={ui.button} disabled={busy}>
          {state === "signingIn" ? t("login.signingIn") : t("login.signIn")}
        </button>
      </form>

      <p className="text-center text-xs text-text-muted">{t("login.or")}</p>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-text-muted">{t("login.linkInstead")}</p>
        <button type="button" className={ui.buttonSecondary} disabled={busy} onClick={onMagicLink}>
          {state === "sending" ? t("login.sending") : t("login.submit")}
        </button>
        {googleEnabled ? (
          <button
            type="button"
            className={ui.buttonSecondary}
            disabled={busy}
            onClick={() => authClient.signIn.social({ provider: "google", callbackURL: next })}
          >
            {t("login.google")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
