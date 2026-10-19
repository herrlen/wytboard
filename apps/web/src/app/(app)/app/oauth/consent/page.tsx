import type { Metadata } from "next";
import { listWorkspacesForUser } from "@wytboard/db";
import { LocaleCorner } from "@/components/locale-corner";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { db } from "@/lib/db";
import { consentClient, toQuery, verifiedConsentQuery } from "@/lib/oauth";
import { requireUser } from "@/lib/session";
import { ConsentForm } from "./consent-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("oauth.title") };
}

/**
 * Zustimmung für eine OAuth-App (claude.ai-Connector, ADR-008): Workspace wählen, sehen, wohin der
 * Code geht (Host der Weiterleitung), Warnung bei unbekannten Hosts. Der Provider schickt die
 * Anfrage signiert hierher; Seite und Aktion prüfen die Signatur.
 */
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getT();
  const oauthQuery = toQuery(await searchParams).toString();
  const user = await requireUser(`/oauth/consent?${oauthQuery}`);
  const query = await verifiedConsentQuery(oauthQuery);
  const client = query ? await consentClient(query) : null;

  const shell = (body: React.ReactNode) => (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-md p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("oauth.title")}</h1>
        {body}
      </section>
    </main>
  );

  if (!client) {
    return shell(
      <p role="alert" className={`mt-4 ${ui.notice}`}>
        {t("oauth.invalid")}
      </p>,
    );
  }

  const { trust } = client;
  const name = client.name ?? t("oauth.unnamed");
  const unverified = trust.kind === "unknown";
  const workspaces = (await listWorkspacesForUser(db, user.id))
    .filter((m) => !m.workspace.lockedAt)
    .map((m) => ({ id: m.workspace.id, name: m.workspace.name }));

  return shell(
    <div className="mt-4 flex flex-col gap-4">
      {unverified ? (
        <div
          role="alert"
          className="rounded-ui border border-danger-border bg-danger-surface p-3 text-sm text-danger"
        >
          <p className="font-semibold">{t("oauth.unverifiedTitle")}</p>
          <p className="mt-1 break-words">{t("oauth.unverifiedText", { host: trust.host })}</p>
        </div>
      ) : null}
      <p className="break-words">
        {t(unverified ? "oauth.requestUnverified" : "oauth.request", { name })}
      </p>
      <ul className="list-disc pl-5 text-sm text-text-muted">
        <li>{t("oauth.scopeRead")}</li>
        <li>{t("oauth.scopeWrite")}</li>
      </ul>
      <div className="rounded-ui border border-border p-3">
        <p className="text-sm text-text-muted">{t("oauth.redirectLabel")}</p>
        <p className="font-mono text-base font-semibold break-all">{trust.host}</p>
        <p className="mt-1 text-sm text-text-muted">
          {t(
            trust.kind === "known"
              ? "oauth.redirectKnown"
              : trust.kind === "loopback"
                ? "oauth.redirectLoopback"
                : "oauth.redirectUnknown",
          )}
        </p>
      </div>
      <ConsentForm
        oauthQuery={oauthQuery}
        workspaces={workspaces}
        email={user.email}
        unverifiedHost={unverified ? trust.host : null}
      />
    </div>,
  );
}
