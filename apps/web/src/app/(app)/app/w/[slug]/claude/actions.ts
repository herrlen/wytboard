"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createApiToken, LimitError, revokeApiToken, revokeOAuthConnection } from "@wytboard/db";
import { TECH_LIMITS, uuidSchema } from "@wytboard/shared";
import { getT } from "@/i18n/server";
import { requireMember, requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";
import { hashToken } from "@/lib/tokens";
import { TOKEN_EXPIRY_DAYS } from "./expiry";
import { newApiToken } from "./token";

export type TokenState = { error?: string; token?: string; name?: string };

const createSchema = z.object({
  workspaceId: uuidSchema,
  name: z.string().trim().min(1).max(TECH_LIMITS.mcpTokenNameMaxLength),
  expiry: z.enum(TOKEN_EXPIRY_DAYS),
});

const claudePath = (slug: string) => `/w/${slug}/claude`;

/**
 * API-Token anlegen (nur Owner/Admin, ADR-008). Der Klartext geht genau einmal an die Seite
 * zurück; gespeichert wird nur der SHA-256-Hash. Das Token handelt mit den Rechten der Person,
 * die es anlegt.
 */
export async function createTokenAction(_: TokenState, formData: FormData): Promise<TokenState> {
  const t = await getT();
  const parsed = createSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    name: formData.get("name") ?? "",
    expiry: formData.get("expiry") ?? "90",
  });
  if (!parsed.success) return { error: t("claude.tokens.nameInvalid") };
  const ctx = await requireRole({ workspaceId: parsed.data.workspaceId }, "admin");
  if (!allow(`mcp-token:${ctx.workspace.id}`, 20, 60 * 60 * 1000)) {
    return { error: t("members.rateLimit") };
  }
  const days = Number(parsed.data.expiry);
  const token = newApiToken();
  try {
    await createApiToken(db, {
      workspaceId: ctx.workspace.id,
      userId: ctx.user.id,
      name: parsed.data.name,
      tokenHash: hashToken(token),
      expiresAt: days > 0 ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : null,
    });
  } catch (error) {
    if (error instanceof LimitError) {
      return { error: t("claude.tokens.limit", { max: TECH_LIMITS.mcpTokensPerWorkspace }) };
    }
    throw error;
  }
  console.info("[mcp] Token angelegt", { workspaceId: ctx.workspace.id });
  revalidatePath(claudePath(ctx.workspace.slug));
  return { token, name: parsed.data.name };
}

/** Token widerrufen (nur Owner/Admin, jedes Token des Workspaces). Wirkt beim nächsten Aufruf. */
export async function revokeTokenAction(formData: FormData) {
  const parsed = z
    .object({ workspaceId: uuidSchema, tokenId: uuidSchema })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/");
  const ctx = await requireRole({ workspaceId: parsed.data.workspaceId }, "admin");
  if (await revokeApiToken(db, ctx.workspace.id, parsed.data.tokenId)) {
    console.info("[mcp] Token widerrufen", { workspaceId: ctx.workspace.id });
  }
  redirect(claudePath(ctx.workspace.slug));
}

/** Eigene OAuth-Verbindung trennen (Zustimmung und alle Tokens dieser App). */
export async function disconnectAppAction(formData: FormData) {
  const parsed = z
    .object({ workspaceId: uuidSchema, clientId: z.string().min(1).max(200) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/");
  const ctx = await requireMember({ workspaceId: parsed.data.workspaceId });
  await revokeOAuthConnection(db, {
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    clientId: parsed.data.clientId,
  });
  redirect(claudePath(ctx.workspace.slug));
}
