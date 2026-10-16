"use client";

import { useState, useTransition, type FormEvent } from "react";
import { setPasswordSchema, TECH_LIMITS } from "@wytboard/shared";
import { PasswordInput } from "@/components/password-input";
import { useT } from "@/i18n/client";
import { asPasswordError, passwordErrorText, type PasswordError } from "@/lib/password-errors";
import { ui } from "@/components/ui";
import { setPasswordAction } from "./actions";

export function SetPasswordForm({ next, email }: { next: string; email: string }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<PasswordError | null>(null);

  // Aktion direkt aufrufen statt <form action>: React leert sonst nach jeder Antwort alle Felder,
  // auch wenn der Server einen Fehler meldet.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = setPasswordSchema.safeParse({
      password: data.get("password"),
      confirm: data.get("confirm"),
    });
    if (!parsed.success) return setError(asPasswordError(parsed.error.issues[0]?.message));
    setError(null);
    startTransition(async () => {
      const result = await setPasswordAction({}, data);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {/* Für Passwortmanager: zu welchem Konto das neue Passwort gehört */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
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
      {error ? (
        <p role="alert" className="text-sm text-text">
          {passwordErrorText(t, error)}
        </p>
      ) : null}
      <button type="submit" className={ui.button} disabled={pending}>
        {pending ? t("password.set.saving") : t("password.set.submit")}
      </button>
    </form>
  );
}
