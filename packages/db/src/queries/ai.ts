import { and, eq, sql } from "drizzle-orm";
import { usageMonth, type AiProviderId, type Plan } from "@wytboard/shared";
import type { Executor } from "../client.js";
import { aiUsage, workspace } from "../schema/index.js";

export interface AiSettings {
  enabled: boolean;
  provider: AiProviderId;
  enabledAt: Date | null;
  plan: Plan;
}

/** KI-Einstellungen eines Workspaces (null, wenn es ihn nicht gibt). */
export async function getAiSettings(tx: Executor, workspaceId: string): Promise<AiSettings | null> {
  const [row] = await tx
    .select({
      enabled: workspace.aiEnabled,
      provider: workspace.aiProvider,
      enabledAt: workspace.aiEnabledAt,
      plan: workspace.plan,
    })
    .from(workspace)
    .where(eq(workspace.id, workspaceId));
  return row ?? null;
}

/**
 * KI ein-/ausschalten und Anbieter wählen. Beim Einschalten werden Zeitpunkt und Person als
 * Nachweis des Opt-ins gespeichert; Ausschalten lässt den Nachweis des letzten Opt-ins stehen.
 */
export async function setAiSettings(
  tx: Executor,
  workspaceId: string,
  userId: string,
  settings: { enabled: boolean; provider: AiProviderId },
): Promise<void> {
  const current = await getAiSettings(tx, workspaceId);
  if (!current) return;
  const switchedOn = settings.enabled && !current.enabled;
  await tx
    .update(workspace)
    .set({
      aiEnabled: settings.enabled,
      aiProvider: settings.provider,
      ...(switchedOn ? { aiEnabledAt: new Date(), aiEnabledBy: userId } : {}),
      updatedAt: new Date(),
    })
    .where(eq(workspace.id, workspaceId));
}

/** Eine KI-Aktion zählen (ein Credit) samt Tokens – nur nach Erfolg aufrufen. */
export async function recordAiUsage(
  tx: Executor,
  workspaceId: string,
  tokens: { inputTokens: number; outputTokens: number },
  month = usageMonth(),
): Promise<number> {
  const [row] = await tx
    .insert(aiUsage)
    .values({ workspaceId, month, credits: 1, ...tokens })
    .onConflictDoUpdate({
      target: [aiUsage.workspaceId, aiUsage.month],
      set: {
        credits: sql`${aiUsage.credits} + 1`,
        inputTokens: sql`${aiUsage.inputTokens} + ${tokens.inputTokens}`,
        outputTokens: sql`${aiUsage.outputTokens} + ${tokens.outputTokens}`,
        updatedAt: new Date(),
      },
    })
    .returning({ credits: aiUsage.credits });
  return row?.credits ?? 0;
}

/** Verbrauchte Credits eines Workspaces im Monat. */
export async function aiCreditsUsed(
  tx: Executor,
  workspaceId: string,
  month = usageMonth(),
): Promise<number> {
  const [row] = await tx
    .select({ credits: aiUsage.credits })
    .from(aiUsage)
    .where(and(eq(aiUsage.workspaceId, workspaceId), eq(aiUsage.month, month)));
  return row?.credits ?? 0;
}
