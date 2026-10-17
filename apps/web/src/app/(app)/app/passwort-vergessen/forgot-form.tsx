"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { emailSchema } from "@wytboard/shared";
import { FormError, useFormError } from "@/components/form-error";
import { useT } from "@/i18n/client";
import { useHydrated } from "@/lib/use-hydrated";
import { authClient } from "@/lib/auth-client";
import { ui } from "@/components/ui";

/** Link zum Zurücksetzen anfordern. Die Antwort ist immer gleich – egal, ob es die Adresse gibt. */
export function ForgotForm({ initialEmail }: { initialEmail: string }) {
  const t = useT();
  const hydrated = useHydrated();
  // Zuletzt abgeschickte Adresse; das Feld ist unkontrolliert (Eingaben vor der Hydrierung bleiben)
  const [email, setEmail] = useState(initialEmail);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError, attempt] = useFormError<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entered = String(new FormData(event.currentTarget).get("email") ?? "");
    setEmail(entered);
    const parsed = emailSchema.safeParse(entered);
    if (!parsed.success) return setError(t("login.errorEmail"));
    setError(null);
    setState("sending");
    const { error: apiError } = await authClient.requestPasswordReset({ email: parsed.data });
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
        <h2 className="font-semibold">{t("password.forgot.sentTitle")}</h2>
        <p className="mt-2 text-sm text-text-muted">{t("password.forgot.sentText", { email })}</p>
        <Link href="/login" className={`mt-4 ${ui.buttonGhost}`}>
          {t("password.forgot.back")}
        </Link>
      </div>
    );
  }

  return (
    <form method="post" className="mt-6 flex flex-col gap-3" onSubmit={onSubmit} noValidate>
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
        defaultValue={email}
        className={ui.input}
      />
      {error ? <FormError attempt={attempt}>{error}</FormError> : null}
      <button type="submit" className={ui.button} disabled={!hydrated || state === "sending"}>
        {state === "sending" ? t("password.forgot.sending") : t("password.forgot.submit")}
      </button>
      <Link href="/login" className={`self-start ${ui.buttonGhost}`}>
        {t("password.forgot.back")}
      </Link>
    </form>
  );
}
