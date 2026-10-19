"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { currentPasswordSchema, TECH_LIMITS } from "@wytboard/shared";
import { FormError, useFormError } from "@/components/form-error";
import { PasswordInput } from "@/components/password-input";
import { useT } from "@/i18n/client";
import { trackEvent } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { continueTo } from "@/lib/navigate";
import { asPasswordError, passwordErrorText } from "@/lib/password-errors";
import { useHydrated } from "@/lib/use-hydrated";
import { ui } from "@/components/ui";

/** Token aus dem Fragment (`#token=…`) – es steht nie in einem Server-Log. */
function tokenFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return token && /^[A-Za-z0-9_-]{16,128}$/.test(token) ? token : null;
}

type Problem = "invalid" | "accountExists";

export function ConfirmForm({ next }: { next: string }) {
  const t = useT();
  const router = useRouter();
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError, attempt] = useFormError<string>();

  useEffect(() => {
    const found = tokenFromHash(window.location.hash);
    // Token aus der Adresszeile nehmen (Verlauf, geteilte Bildschirme); `next` bleibt stehen
    if (found) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Fragment gibt es erst im Browser
    setToken(found);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const parsed = currentPasswordSchema.safeParse(
      new FormData(event.currentTarget).get("password"),
    );
    if (!parsed.success) {
      return setError(passwordErrorText(t, asPasswordError(parsed.error.issues[0]?.message)));
    }
    setError(null);
    setPending(true);
    const { error: apiError } = await authClient.$fetch("/register/confirm", {
      method: "POST",
      body: { token, password: parsed.data },
    });
    if (apiError) {
      setPending(false);
      const password = formRef.current?.elements.namedItem("password");
      if (password instanceof HTMLInputElement) password.value = "";
      const code = (apiError as { code?: string }).code;
      if (apiError.status === 429) return setError(t("login.errorRateLimit"));
      if (code === "WRONG_PASSWORD") {
        return setError(
          t("register.confirm.wrongPassword", { max: TECH_LIMITS.registrationConfirmAttempts }),
        );
      }
      if (code === "ACCOUNT_EXISTS") return setProblem("accountExists");
      if (code === "INVALID_LINK") return setProblem("invalid");
      if (code === "COMPANY_EMAIL_REQUIRED") return setError(t("auth.companyEmailRequired"));
      return setError(t("login.errorGeneric"));
    }
    trackEvent("Account", "Signup completed");
    // Angemeldet (Sitzungs-Cookie gesetzt) → Ziel, ohne Ziel die App (Onboarding)
    if (next.startsWith("/api/")) return continueTo(next, router.replace);
    router.replace(next);
    router.refresh();
  }

  if (token === undefined) return null;
  if (token === null || problem === "invalid") {
    return (
      <div className="mt-6 flex flex-col gap-4">
        <p role="alert" className={ui.notice}>
          {t("register.confirm.invalid")}
        </p>
        <Link
          href={next === "/" ? "/registrieren" : `/registrieren?next=${encodeURIComponent(next)}`}
          className={ui.button}
        >
          {t("register.confirm.registerAgain")}
        </Link>
      </div>
    );
  }
  if (problem === "accountExists") {
    return (
      <div className="mt-6 flex flex-col gap-4">
        <p role="alert" className={ui.notice}>
          {t("register.confirm.accountExists")}
        </p>
        <Link
          href={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`}
          className={ui.button}
        >
          {t("register.confirm.toLogin")}
        </Link>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      method="post"
      onSubmit={onSubmit}
      className="mt-6 flex flex-col gap-4"
      noValidate
    >
      <PasswordInput
        id="password"
        name="password"
        label={t("register.confirm.passwordLabel")}
        autoComplete="current-password"
        invalid={Boolean(error)}
      />
      {error ? (
        <FormError attempt={attempt} focus>
          {error}
        </FormError>
      ) : null}
      <button type="submit" className={ui.button} disabled={!hydrated || pending}>
        {pending ? t("register.confirm.submitting") : t("register.confirm.submit")}
      </button>
    </form>
  );
}
