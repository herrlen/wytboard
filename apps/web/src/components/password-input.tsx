"use client";

import { useState, type ChangeEvent } from "react";
import { TECH_LIMITS } from "@wytboard/shared";
import { useT } from "@/i18n/client";
import { ui } from "./ui";

interface Props {
  id: string;
  name: string;
  label: string;
  /** "current-password" beim Anmelden/Bestätigen, "new-password" beim Festlegen (Passwortmanager) */
  autoComplete: "current-password" | "new-password";
  value?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** ID eines Hinweis- oder Fehlertexts */
  describedBy?: string;
  invalid?: boolean;
}

/** Passwortfeld mit Anzeigen/Verbergen-Knopf – per Tastatur erreichbar, Zustand per aria-pressed. */
export function PasswordInput({
  id,
  name,
  label,
  autoComplete,
  value,
  onChange,
  describedBy,
  invalid,
}: Props) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <label className={ui.label} htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          maxLength={TECH_LIMITS.passwordMaxLength}
          value={value}
          onChange={onChange}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={`${ui.input} pr-24`}
        />
        <button
          type="button"
          aria-controls={id}
          aria-pressed={visible}
          aria-label={t(visible ? "password.hideLabel" : "password.showLabel", { field: label })}
          onClick={() => setVisible((v) => !v)}
          className={`absolute inset-y-0 right-1 my-1 ${ui.buttonGhost} focus-visible:outline-2 focus-visible:outline-brand`}
        >
          {visible ? t("password.hide") : t("password.show")}
        </button>
      </div>
    </div>
  );
}
