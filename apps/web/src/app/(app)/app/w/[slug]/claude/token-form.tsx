"use client";

import { useActionState } from "react";
import { TECH_LIMITS } from "@wytboard/shared";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";
import { createTokenAction, type TokenState } from "./actions";
import { CopyField } from "./copy-field";
import { TOKEN_EXPIRY_DAYS } from "./expiry";

/** Neues Token: Name und Laufzeit; danach einmal Token und fertiger Befehl für Claude Code. */
export function TokenForm({ workspaceId, mcpUrl }: { workspaceId: string; mcpUrl: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<TokenState, FormData>(createTokenAction, {});
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <label htmlFor="token-name" className={ui.label}>
            {t("claude.tokens.nameLabel")}
          </label>
          <input
            id="token-name"
            name="name"
            required
            maxLength={TECH_LIMITS.mcpTokenNameMaxLength}
            placeholder={t("claude.tokens.namePlaceholder")}
            className={ui.input}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="token-expiry" className={ui.label}>
            {t("claude.tokens.expiryLabel")}
          </label>
          <select id="token-expiry" name="expiry" defaultValue="90" className={ui.input}>
            {TOKEN_EXPIRY_DAYS.map((days) => (
              <option key={days} value={days}>
                {days === "0" ? t("claude.tokens.noExpiry") : t("claude.tokens.days", { days })}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={ui.button} disabled={pending}>
          {t("claude.tokens.create")}
        </button>
      </form>
      {state.error ? (
        <p role="alert" className={ui.notice}>
          {state.error}
        </p>
      ) : null}
      {state.token ? (
        <div role="status" className={`${ui.notice} flex flex-col gap-3`}>
          <p className="font-medium">
            {t("claude.tokens.createdOnce", { name: state.name ?? "" })}
          </p>
          <CopyField id="new-token" label={t("claude.tokens.tokenLabel")} value={state.token} />
          <CopyField
            id="new-token-command"
            label={t("claude.tokens.commandLabel")}
            value={`claude mcp add --transport http wytboard ${mcpUrl} --header "Authorization: Bearer ${state.token}"`}
          />
        </div>
      ) : null}
    </div>
  );
}
