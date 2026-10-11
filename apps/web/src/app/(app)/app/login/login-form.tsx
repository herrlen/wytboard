"use client";

import { useState, type FormEvent } from "react";
import { emailSchema } from "@wytboard/shared";
import { authClient } from "@/lib/auth-client";
import { ui } from "@/components/ui";

interface Texts {
  emailLabel: string;
  submit: string;
  sending: string;
  sentTitle: string;
  sentText: string;
  otherEmail: string;
  or: string;
  google: string;
  errorGeneric: string;
  errorRateLimit: string;
}

export function LoginForm({
  next,
  googleEnabled,
  texts,
}: {
  next: string;
  googleEnabled: boolean;
  texts: Texts;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setError(texts.errorGeneric);
    setError(null);
    setState("sending");
    const { error: apiError } = await authClient.signIn.magicLink({
      email: parsed.data,
      callbackURL: next,
      errorCallbackURL: `/login?error=link&next=${encodeURIComponent(next)}`,
    });
    if (apiError) {
      setState("idle");
      setError(apiError.status === 429 ? texts.errorRateLimit : texts.errorGeneric);
      return;
    }
    setState("sent");
  }

  if (state === "sent") {
    return (
      <div className="mt-6" role="status">
        <h2 className="font-semibold">{texts.sentTitle}</h2>
        <p className="mt-2 text-sm text-text-muted">{texts.sentText.replace("{email}", email)}</p>
        <button type="button" className={`mt-4 ${ui.buttonGhost}`} onClick={() => setState("idle")}>
          {texts.otherEmail}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-4">
      <form className="flex flex-col gap-3" onSubmit={onSubmit} noValidate>
        <label className={ui.label} htmlFor="email">
          {texts.emailLabel}
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={ui.input}
        />
        {error ? (
          <p role="alert" className="text-sm text-text">
            {error}
          </p>
        ) : null}
        <button type="submit" className={ui.button} disabled={state === "sending"}>
          {state === "sending" ? texts.sending : texts.submit}
        </button>
      </form>
      {googleEnabled ? (
        <>
          <p className="text-center text-xs text-text-muted">{texts.or}</p>
          <button
            type="button"
            className={ui.buttonSecondary}
            onClick={() => authClient.signIn.social({ provider: "google", callbackURL: next })}
          >
            {texts.google}
          </button>
        </>
      ) : null}
    </div>
  );
}
