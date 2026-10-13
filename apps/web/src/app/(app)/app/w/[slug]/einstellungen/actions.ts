"use server";

import { configuredProviders } from "@wytboard/ai";
import { setAiSettings } from "@wytboard/db";
import { AI_PROVIDERS, uuidSchema } from "@wytboard/shared";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allow } from "@/lib/rate-limit";

const settingsPath = (slug: string, params?: Record<string, string>) =>
  `/w/${slug}/einstellungen${params ? `?${new URLSearchParams(params)}` : ""}`;

const schema = z.object({
  workspaceId: uuidSchema,
  enabled: z.enum(["on"]).optional(),
  provider: z.enum(AI_PROVIDERS),
});

/** KI ein-/ausschalten und Anbieter wählen – nur Admins (Opt-in je Workspace, DSGVO). */
export async function saveAiSettingsAction(formData: FormData) {
  const parsed = schema.safeParse({
    workspaceId: formData.get("workspaceId"),
    enabled: formData.get("enabled") ?? undefined,
    provider: formData.get("provider"),
  });
  const ws = uuidSchema.safeParse(formData.get("workspaceId"));
  if (!ws.success) redirect("/");
  const ctx = await requireRole({ workspaceId: ws.data }, "admin");
  if (!parsed.success) redirect(settingsPath(ctx.workspace.slug, { fehler: "eingabe" }));
  if (!allow(`ai-settings:${ctx.workspace.id}`, 20, 60_000))
    redirect(settingsPath(ctx.workspace.slug, { fehler: "rate" }));
  const enabled = parsed.data.enabled === "on";
  if (enabled && !configuredProviders(env).includes(parsed.data.provider))
    redirect(settingsPath(ctx.workspace.slug, { fehler: "anbieter" }));
  await setAiSettings(db, ctx.workspace.id, ctx.user.id, {
    enabled,
    provider: parsed.data.provider,
  });
  redirect(settingsPath(ctx.workspace.slug, { gespeichert: "1" }));
}
