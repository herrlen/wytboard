"use client";

import { useActionState, useState } from "react";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";
import { consentAction, type ConsentState } from "./actions";

/** Erlauben/Ablehnen mit Workspace-Wahl; bei unbekanntem Host erst nach ausdrücklichem Häkchen. */
export function ConsentForm({
  oauthQuery,
  workspaces,
  email,
  unverifiedHost,
}: {
  oauthQuery: string;
  workspaces: { id: string; name: string }[];
  email: string;
  unverifiedHost: string | null;
}) {
  const t = useT();
  const [state, action, pending] = useActionState<ConsentState, FormData>(consentAction, {});
  const [confirmed, setConfirmed] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="oauthQuery" value={oauthQuery} />
      {workspaces.length === 0 ? (
        <p role="alert" className={ui.notice}>
          {t("oauth.noWorkspace")}
        </p>
      ) : workspaces.length === 1 ? (
        <>
          <input type="hidden" name="workspaceId" value={workspaces[0]!.id} />
          <p className="font-medium">
            {t("oauth.oneWorkspace", { workspace: workspaces[0]!.name })}
          </p>
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <label htmlFor="oauth-workspace" className={ui.label}>
            {t("oauth.workspaceLabel")}
          </label>
          <select id="oauth-workspace" name="workspaceId" className={ui.input}>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="text-sm text-text-muted">{t("oauth.signedInAs", { email })}</p>
      {unverifiedHost ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="confirmUnverified"
            value="yes"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.currentTarget.checked)}
            className="mt-0.5 size-4 shrink-0 accent-brand"
          />
          <span className="break-words">
            {t("oauth.unverifiedConfirm", { host: unverifiedHost })}
          </span>
        </label>
      ) : null}
      {state.error ? (
        <p role="alert" className={ui.notice}>
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="accept"
          value="yes"
          className={ui.button}
          disabled={pending || workspaces.length === 0 || (unverifiedHost !== null && !confirmed)}
        >
          {unverifiedHost ? t("oauth.allowUnverified") : t("oauth.allow")}
        </button>
        <button
          type="submit"
          name="accept"
          value="no"
          className={ui.buttonSecondary}
          disabled={pending}
        >
          {t("oauth.deny")}
        </button>
      </div>
      <p className="text-sm text-text-muted">{t("oauth.revokeHint")}</p>
    </form>
  );
}
