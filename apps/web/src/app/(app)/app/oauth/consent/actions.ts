"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { listWorkspacesForUser, setOAuthWorkspace } from "@wytboard/db";
import { getT } from "@/i18n/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { consentClient, verifiedConsentQuery } from "@/lib/oauth";
import { requireUser } from "@/lib/session";

export type ConsentState = { error?: string };

const input = z.object({
  oauthQuery: z.string().min(1).max(8000),
  workspaceId: z.uuid().optional(),
  accept: z.enum(["yes", "no"]),
  confirmUnverified: z.literal("yes").optional(),
});

/**
 * Workspace-Wahl speichern, dann den Provider den Code ausstellen und zur App weiterleiten lassen
 * (bzw. die Ablehnung melden). Prüft serverseitig erneut: Signatur, App, Weiterleitung, die
 * Bestätigung bei unbekanntem Host und die Mitgliedschaft im gewählten Workspace.
 */
export async function consentAction(_: ConsentState, formData: FormData): Promise<ConsentState> {
  const t = await getT();
  const user = await requireUser();
  const parsed = input.safeParse({
    oauthQuery: formData.get("oauthQuery"),
    workspaceId: formData.get("workspaceId") || undefined,
    accept: formData.get("accept"),
    confirmUnverified: formData.get("confirmUnverified") || undefined,
  });
  if (!parsed.success) return { error: t("oauth.invalid") };
  const { oauthQuery, workspaceId, accept, confirmUnverified } = parsed.data;
  const query = await verifiedConsentQuery(oauthQuery);
  const clientId = query?.get("client_id");
  if (!query || !clientId) return { error: t("oauth.invalid") };

  if (accept === "yes") {
    const client = await consentClient(query);
    if (!client) return { error: t("oauth.invalid") };
    if (client.trust.kind === "unknown" && confirmUnverified !== "yes") {
      return { error: t("oauth.unverifiedRequired") };
    }
    const memberships = (await listWorkspacesForUser(db, user.id)).filter(
      (m) => !m.workspace.lockedAt,
    );
    const chosen =
      memberships.find((m) => m.workspace.id === workspaceId) ??
      (memberships.length === 1 ? memberships[0] : undefined);
    if (!chosen) return { error: t("oauth.noWorkspace") };
    await setOAuthWorkspace(db, { userId: user.id, clientId, workspaceId: chosen.workspace.id });
  }

  // Als echte Anfrage über den Auth-Handler: Beim Erlauben führt der Provider /oauth2/authorize
  // erneut aus und braucht dafür ein Request-Objekt (auth.api ohne Request reicht nicht).
  const incoming = await headers();
  const res = await auth.handler(
    new Request(new URL("/api/auth/oauth2/consent", env.APP_URL), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: incoming.get("cookie") ?? "",
        origin: new URL(env.APP_URL).origin,
      },
      body: JSON.stringify({ accept: accept === "yes", oauth_query: oauthQuery }),
    }),
  );
  const data = (await res.json().catch(() => null)) as {
    redirect_uri?: string;
    url?: string;
  } | null;
  const target = data?.redirect_uri ?? data?.url;
  if (!res.ok || !target) {
    console.error("[oauth] Zustimmung fehlgeschlagen", { status: res.status });
    return { error: t("oauth.invalid") };
  }
  if (accept === "yes") {
    console.info("[oauth] App verbunden", { workspaceId: workspaceId ?? null });
  }
  redirect(target);
}
