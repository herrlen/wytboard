"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { registerSchema, TECH_LIMITS } from "@wytboard/shared";
import { FormError, useFormError } from "@/components/form-error";
import { PasswordInput } from "@/components/password-input";
import { useT } from "@/i18n/client";
import { authClient } from "@/lib/auth-client";
import { passwordErrorText, asPasswordError } from "@/lib/password-errors";
import { useHydrated } from "@/lib/use-hydrated";
import { ui } from "@/components/ui";

type Field = "name" | "email" | "password";

/**
 * Registrieren: Die Antwort ist immer „Schau in dein Postfach“ – egal, ob es zur Adresse schon ein
 * Konto gibt (dann kommt dort eine andere Mail an). Felder unkontrolliert: Was vor der Hydrierung
 * getippt wurde, bleibt stehen.
 */
export function RegisterForm({
  next,
  privacyUrl,
  termsUrl,
}: {
  next: string;
  privacyUrl: string;
  termsUrl: string;
}) {
  const t = useT();
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [sentTo, setSentTo] = useState("");
  const [error, setError, attempt] = useFormError<{ field: Field | null; text: string }>();

  // Link aus der Mail „Noch kein Konto“: Adresse steht im Fragment (#email=…, erreicht keinen
  // Server). Nur vorausfüllen, wenn das Feld noch leer ist; danach das Fragment entfernen.
  useEffect(() => {
    const address = new URLSearchParams(window.location.hash.slice(1)).get("email");
    if (!address) return;
    const field = formRef.current?.elements.namedItem("email");
    if (field instanceof HTMLInputElement && !field.value) field.value = address.slice(0, 254);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  function fieldError(field: Field, message?: string): { field: Field; text: string } {
    if (field === "name") return { field, text: t("register.errorName") };
    if (field === "email") return { field, text: t("login.errorEmail") };
    return { field, text: passwordErrorText(t, asPasswordError(message)) };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = registerSchema.safeParse({
      name: data.get("name"),
      email: data.get("email"),
      password: data.get("password"),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = (issue?.path[0] as Field | undefined) ?? "email";
      return setError(fieldError(field, issue?.message));
    }
    setError(null);
    setState("sending");
    const { error: apiError } = await authClient.$fetch("/register", {
      method: "POST",
      body: { ...parsed.data, callbackURL: next },
    });
    if (apiError) {
      setState("idle");
      const code = (apiError as { code?: string }).code;
      if (code === "COMPANY_EMAIL_REQUIRED") {
        return setError({ field: "email", text: t("auth.companyEmailRequired") });
      }
      if (code === "NAME" || code === "EMAIL" || code === "PASSWORD") {
        return setError(fieldError(code.toLowerCase() as Field));
      }
      return setError({
        field: null,
        text: apiError.status === 429 ? t("login.errorRateLimit") : t("login.errorGeneric"),
      });
    }
    // Das Passwort bleibt nicht im Formular stehen
    const password = formRef.current?.elements.namedItem("password");
    if (password instanceof HTMLInputElement) password.value = "";
    setSentTo(parsed.data.email);
    setState("sent");
  }

  if (state === "sent") {
    return (
      <div className="mt-6" role="status">
        <h2 className="font-semibold">{t("register.sentTitle")}</h2>
        <p className="mt-2 text-sm text-text-muted">
          {t("register.sentText", { email: sentTo, hours: TECH_LIMITS.registrationTtlHours })}
        </p>
        <button type="button" className={`mt-4 ${ui.buttonGhost}`} onClick={() => setState("idle")}>
          {t("register.otherEmail")}
        </button>
      </div>
    );
  }

  const loginHref = next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
  return (
    <div className="mt-6 flex flex-col gap-4">
      {/* method="post": Selbst ein natives Absenden (vor der Hydrierung) legt das Passwort nie in die URL. */}
      <form
        ref={formRef}
        method="post"
        className="flex flex-col gap-3"
        onSubmit={onSubmit}
        noValidate
      >
        <div className="flex flex-col gap-1">
          <label className={ui.label} htmlFor="name">
            {t("register.nameLabel")}
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            required
            maxLength={80}
            aria-invalid={error?.field === "name" || undefined}
            className={ui.input}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className={ui.label} htmlFor="email">
            {t("register.emailLabel")}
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
            aria-invalid={error?.field === "email" || undefined}
            className={ui.input}
          />
        </div>
        <PasswordInput
          id="password"
          name="password"
          label={t("register.passwordLabel")}
          autoComplete="new-password"
          describedBy="password-hint"
          invalid={error?.field === "password"}
        />
        <p id="password-hint" className="-mt-2 text-sm text-text-muted">
          {t("password.hint", { min: TECH_LIMITS.passwordMinLength })}
        </p>
        <p className="text-sm text-text-muted">
          {t("register.termsBefore")}
          <a
            href={termsUrl}
            className="rounded-ui text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand"
          >
            {t("register.termsLink")}
          </a>
          {t("register.termsAfter")}
          {t("register.privacyBefore")}
          <a
            href={privacyUrl}
            className="rounded-ui text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand"
          >
            {t("register.privacyLink")}
          </a>
          {t("register.privacyAfter")}
        </p>
        {error ? (
          <FormError attempt={attempt} focus>
            {error.text}
          </FormError>
        ) : null}
        <button type="submit" className={ui.button} disabled={!hydrated || state === "sending"}>
          {state === "sending" ? t("register.submitting") : t("register.submit")}
        </button>
      </form>
      <p className="border-t border-border pt-4 text-center text-sm text-text-muted">
        {t("register.hasAccount")}{" "}
        <Link
          href={loginHref}
          className="rounded-ui font-medium text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t("register.login")}
        </Link>
      </p>
    </div>
  );
}
