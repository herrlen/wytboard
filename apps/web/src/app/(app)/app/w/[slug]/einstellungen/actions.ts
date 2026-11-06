"use server";

import { looksLikeAnthropicKey, verifyAnthropicKey } from "@wytboard/ai";
import { getAiSettings, setAiEnabled, setAiKey } from "@wytboard/db";
import { uuidSchema } from "@wytboard/shared";
import { redirect } from "next/navigation";
import { aiKeyHint, encryptAiKey } from "@/lib/ai-key";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allow } from "@/lib/rate-limit";

const settingsPath = (slug: string, params?: Record<string, string>) =>
  `/w/${slug}/einstellungen${params ? `?${new URLSearchParams(params)}` : ""}`;

/** Nur Admins; gemeinsamer Anfang aller Aktionen dieser Seite. */
async function adminContext(formData: FormData) {
  const ws = uuidSchema.safeParse(formData.get("workspaceId"));
  if (!ws.success) redirect("/");
  const ctx = await requireRole({ workspaceId: ws.data }, "admin");
  if (!allow(`ai-settings:${ctx.workspace.id}`, 20, 60_000))
    redirect(settingsPath(ctx.workspace.slug, { fehler: "rate" }));
  return ctx;
}

/**
 * Anthropic-Schlüssel des Workspaces hinterlegen: Form prüfen, bei Anthropic gegenprüfen (kostet
 * keine Tokens), verschlüsselt speichern. Der Klartext wird nirgends protokolliert.
 */
export async function saveAiKeyAction(formData: FormData) {
  const ctx = await adminContext(formData);
  const key = String(formData.get("apiKey") ?? "").trim();
  if (!looksLikeAnthropicKey(key))
    redirect(settingsPath(ctx.workspace.slug, { fehler: "schluessel" }));
  if (env.AI_FAKE !== "1") {
    const check = await verifyAnthropicKey(key);
    if (check !== "ok")
      redirect(
        settingsPath(ctx.workspace.slug, {
          fehler: check === "invalid" ? "schluessel" : "anthropic",
        }),
      );
  }
  await setAiKey(db, ctx.workspace.id, {
    encrypted: encryptAiKey(key, ctx.workspace.id),
    hint: aiKeyHint(key),
  });
  redirect(settingsPath(ctx.workspace.slug, { gespeichert: "schluessel" }));
}

/** Schlüssel entfernen – schaltet die KI im Workspace aus. */
export async function removeAiKeyAction(formData: FormData) {
  const ctx = await adminContext(formData);
  await setAiKey(db, ctx.workspace.id, null);
  redirect(settingsPath(ctx.workspace.slug, { gespeichert: "entfernt" }));
}

/** KI ein-/ausschalten (Opt-in, DSGVO); einschalten nur mit hinterlegtem Schlüssel. */
export async function saveAiEnabledAction(formData: FormData) {
  const ctx = await adminContext(formData);
  const enabled = formData.get("enabled") === "on";
  const settings = await getAiSettings(db, ctx.workspace.id);
  if (enabled && !settings?.hasKey)
    redirect(settingsPath(ctx.workspace.slug, { fehler: "ohne-schluessel" }));
  await setAiEnabled(db, ctx.workspace.id, ctx.user.id, enabled);
  redirect(settingsPath(ctx.workspace.slug, { gespeichert: "1" }));
}
