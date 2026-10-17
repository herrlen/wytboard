"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { setPasswordSchema, TECH_LIMITS } from "@wytboard/shared";
import { FormError, useFormError } from "@/components/form-error";
import { PasswordInput } from "@/components/password-input";
import { useT } from "@/i18n/client";
import { useHydrated } from "@/lib/use-hydrated";
import { authClient } from "@/lib/auth-client";
import { asPasswordError, passwordErrorText, type PasswordError } from "@/lib/password-errors";
import { ui } from "@/components/ui";

/** Token aus dem Fragment (`#token=…`) – es wird nie an den Server geschickt oder geloggt. */
function tokenFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return token && /^[A-Za-z0-9_-]{16,128}$/.test(token) ? token : null;
}

export function ResetForm() {
  const t = useT();
  const hydrated = useHydrated();
  const router = useRouter();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [error, setError, attempt] = useFormError<PasswordError>();
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const found = tokenFromHash(window.location.hash);
    // Token aus der Adresszeile nehmen (Verlauf, geteilte Bildschirme)
    if (found) window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Fragment gibt es erst im Browser
    setToken(found);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const data = new FormData(event.currentTarget);
    const parsed = setPasswordSchema.safeParse({
      password: data.get("password"),
      confirm: data.get("confirm"),
    });
    if (!parsed.success) return setError(asPasswordError(parsed.error.issues[0]?.message));
    setError(null);
    setPending(true);
    const { error: apiError } = await authClient.resetPassword({
      newPassword: parsed.data.password,
      token,
    });
    if (apiError) {
      setPending(false);
      if (apiError.status === 429) return setError("rateLimit");
      // Abgelaufen, schon benutzt oder unbekannt – alles dieselbe Meldung
      return setInvalid(true);
    }
    // Alle Sitzungen sind beendet; auch das Cookie in diesem Browser räumen.
    await authClient.signOut().catch(() => undefined);
    router.replace("/login?zurueckgesetzt=1");
  }

  if (token === undefined) return null;
  if (token === null || invalid) {
    return (
      <div className="mt-6 flex flex-col gap-4">
        <p role="alert" className={ui.notice}>
          {t("password.reset.invalid")}
        </p>
        <Link href="/passwort-vergessen" className={ui.button}>
          {t("password.reset.requestNew")}
        </Link>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} className="mt-6 flex flex-col gap-4" noValidate>
      <PasswordInput
        id="password"
        name="password"
        label={t("password.set.new")}
        autoComplete="new-password"
        describedBy="password-hint"
        invalid={error === "tooShort" || error === "tooLong"}
      />
      <p id="password-hint" className="-mt-2 text-sm text-text-muted">
        {t("password.hint", { min: TECH_LIMITS.passwordMinLength })}
      </p>
      <PasswordInput
        id="confirm"
        name="confirm"
        label={t("password.set.confirm")}
        autoComplete="new-password"
        invalid={error === "mismatch"}
      />
      {error ? <FormError attempt={attempt}>{passwordErrorText(t, error)}</FormError> : null}
      <button type="submit" className={ui.button} disabled={!hydrated || pending}>
        {pending ? t("password.set.saving") : t("password.reset.submit")}
      </button>
    </form>
  );
}
