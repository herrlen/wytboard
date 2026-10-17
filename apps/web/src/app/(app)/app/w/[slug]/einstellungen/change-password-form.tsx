"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { changePasswordSchema, TECH_LIMITS } from "@wytboard/shared";
import { FormError, useFormError } from "@/components/form-error";
import { PasswordInput } from "@/components/password-input";
import { useT } from "@/i18n/client";
import { useHydrated } from "@/lib/use-hydrated";
import { asPasswordError, passwordErrorText, type PasswordError } from "@/lib/password-errors";
import { ui } from "@/components/ui";
import { changePasswordAction } from "./password-actions";

export function ChangePasswordForm({ email }: { email: string }) {
  const t = useT();
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError, attempt] = useFormError<PasswordError>();
  const [ok, setOk] = useState(false);

  // Aktion direkt aufrufen statt <form action>: React leert sonst nach jeder Antwort alle Felder,
  // auch wenn das aktuelle Passwort nur vertippt war.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = changePasswordSchema.safeParse({
      currentPassword: data.get("currentPassword"),
      password: data.get("password"),
      confirm: data.get("confirm"),
    });
    setOk(false);
    if (!parsed.success) return setError(asPasswordError(parsed.error.issues[0]?.message));
    setError(null);
    startTransition(async () => {
      const result = await changePasswordAction({}, data);
      if (result.error) return setError(result.error);
      // Kein Passwort bleibt im Formular stehen
      formRef.current?.reset();
      setOk(true);
    });
  }

  return (
    <form
      ref={formRef}
      method="post"
      onSubmit={onSubmit}
      className="flex max-w-md flex-col gap-4"
      noValidate
    >
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <PasswordInput
        id="currentPassword"
        name="currentPassword"
        label={t("settings.password.current")}
        autoComplete="current-password"
        invalid={error === "required" || error === "wrongCurrent"}
      />
      <PasswordInput
        id="newPassword"
        name="password"
        label={t("settings.password.new")}
        autoComplete="new-password"
        describedBy="new-password-hint"
        invalid={error === "tooShort" || error === "tooLong" || error === "same"}
      />
      <p id="new-password-hint" className="-mt-2 text-sm text-text-muted">
        {t("password.hint", { min: TECH_LIMITS.passwordMinLength })}
      </p>
      <PasswordInput
        id="confirmPassword"
        name="confirm"
        label={t("settings.password.confirm")}
        autoComplete="new-password"
        invalid={error === "mismatch"}
      />
      {error ? (
        <FormError attempt={attempt}>{passwordErrorText(t, error)}</FormError>
      ) : ok ? (
        <p role="status" className={ui.notice}>
          {t("settings.password.changed")}
        </p>
      ) : null}
      <div>
        <button type="submit" className={ui.button} disabled={!hydrated || pending}>
          {pending ? t("settings.password.saving") : t("settings.password.submit")}
        </button>
      </div>
    </form>
  );
}
