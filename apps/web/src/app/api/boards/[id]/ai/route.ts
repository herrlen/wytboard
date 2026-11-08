import { AiError, BOARD_FORMATS, providerFor, runAiTask, type AiTask } from "@wytboard/ai";
import { aiCreditsUsed, getAiKeyEncrypted, getAiSettings, recordAiUsage } from "@wytboard/db";
import { canEditWhileLocked, hasWorkspaceRole, TECH_LIMITS } from "@wytboard/shared";
import { z } from "zod";
import { decryptAiKey } from "@/lib/ai-key";
import { boardAccess, jsonError, readJson, TOO_LARGE } from "@/lib/api-authz";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allow } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const NO_STORE = { "Cache-Control": "no-store" };
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * KI-Status für das Panel: eingeschaltet? Schlüssel hinterlegt? Darf diese Person? Verbrauch.
 * Nur Workspace-Mitglieder (keine Gäste über Share-Link – die haben keine Session).
 */
export async function GET(_request: Request, { params }: Params) {
  const access = await boardAccess((await params).id);
  if (!access.ok) return access.response;
  const settings = await getAiSettings(db, access.workspace.id);
  const used = await aiCreditsUsed(db, access.workspace.id);
  return Response.json(
    {
      enabled: settings?.enabled ?? false,
      configured: (settings?.hasKey ?? false) || env.AI_FAKE === "1",
      canUse:
        hasWorkspaceRole(access.role, "member") &&
        canEditWhileLocked(access.boardRole, access.board.locked),
      isAdmin: hasWorkspaceRole(access.role, "admin"),
      workspaceSlug: access.workspace.slug,
      used,
    },
    { headers: NO_STORE },
  );
}

const itemsSchema = z
  .array(
    z.object({
      id: z.string().min(1).max(64),
      text: z.string().trim().min(1).max(TECH_LIMITS.aiSelectionTextMaxLength),
    }),
  )
  .min(1)
  .max(TECH_LIMITS.aiSelectionMaxShapes);
const prompt = z.string().trim().max(TECH_LIMITS.aiPromptMaxLength);

const taskSchema: z.ZodType<AiTask> = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("board"),
    prompt: prompt.min(3),
    format: z.enum([...BOARD_FORMATS, "auto"]),
  }),
  z.object({ type: z.literal("cluster"), items: itemsSchema }),
  z.object({ type: z.literal("summarize"), items: itemsSchema }),
  z.object({ type: z.literal("ideas"), items: itemsSchema, prompt }),
]);

/**
 * KI-Aufgabe mit dem Anthropic-Schlüssel des Workspaces ausführen. Antwort als NDJSON-Stream:
 * `status`-Zeilen während das Modell arbeitet, am Ende `result` oder `error`. Gezählt wird erst
 * nach Erfolg. An den Anbieter gehen
 * nur Anfrage und Formtexte – keine Namen, keine Autoren; in Logs nur Codes und Zahlen (Regel 5).
 */
export async function POST(request: Request, { params }: Params) {
  const access = await boardAccess((await params).id);
  if (!access.ok) return access.response;
  if (!hasWorkspaceRole(access.role, "member")) return jsonError(403, "forbidden");
  if (!canEditWhileLocked(access.boardRole, access.board.locked))
    return jsonError(403, "forbidden");
  const input = await readJson(request, 256 * 1024);
  if (input === TOO_LARGE) return jsonError(413, "too_large");
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return jsonError(400, "invalid");

  const settings = await getAiSettings(db, access.workspace.id);
  if (!settings?.enabled) return jsonError(403, "ai_disabled");
  // Schlüssel des Workspaces – Kosten laufen über dessen eigenes Anthropic-Konto
  const stored = await getAiKeyEncrypted(db, access.workspace.id);
  const provider = providerFor(stored ? decryptAiKey(stored, access.workspace.id) : null, env);
  if (!provider) return jsonError(409, "ai_not_configured");
  if (!allow(`ai:${access.user.id}`, TECH_LIMITS.aiRequestsPerMinute, 60_000))
    return jsonError(429, "rate_limited");
  if (!allow(`ai-day:${access.workspace.id}`, TECH_LIMITS.aiRequestsPerDayPerWorkspace, DAY_MS))
    return jsonError(429, "rate_limited");

  const workspaceId = access.workspace.id;
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());
  const encoder = new TextEncoder();
  const started = Date.now();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      // Bricht der Browser ab, ist der Stream schon zu – dann nichts mehr schreiben
      const send = (line: object) => {
        if (closed || abort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          closed = true;
        }
      };
      try {
        const { result, usage } = await runAiTask(provider, parsed.data, {
          signal: abort.signal,
          onProgress: (stage) => send({ type: "status", stage }),
        });
        const used = await recordAiUsage(db, workspaceId, usage);
        send({ type: "result", result, used });
      } catch (error) {
        const code = error instanceof AiError ? error.code : "unavailable";
        const detail = error instanceof AiError ? (error.detail ?? "") : "intern";
        if (code !== "aborted")
          console.warn(`KI fehlgeschlagen: ${code} ${detail} nach ${Date.now() - started} ms`);
        send({ type: "error", code });
      } finally {
        if (!closed && !abort.signal.aborted) controller.close();
        closed = true;
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(body, {
    headers: { ...NO_STORE, "Content-Type": "application/x-ndjson; charset=utf-8" },
  });
}
