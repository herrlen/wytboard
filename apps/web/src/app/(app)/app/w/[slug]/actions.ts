"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createBoard,
  createFolder,
  deleteBoardForever,
  deleteFolder,
  deleteTemplate,
  getBoard,
  getBoardMemberRole,
  LimitError,
  moveBoard,
  renameBoard,
  renameFolder,
  restoreBoard,
  setFavorite,
  trashBoard,
  type BoardContent,
} from "@wytboard/db";
import {
  boardTitleSchema,
  canManageBoard,
  effectiveBoardRole,
  folderNameSchema,
  uuidSchema,
  type DashboardBoardAction,
} from "@wytboard/shared";
import { templateDocument } from "@/canvas/board-content";
import { createdMarker } from "@/lib/analytics-url";
import { matomoEnabled } from "@/lib/matomo";
import { removeBoardAssets } from "@/lib/assets";
import { requireRole } from "@/lib/authz";
import { copyBoardContent, discardCopiedFiles } from "@/lib/board-copy";
import { db } from "@/lib/db";
import { safeNext } from "@/lib/session";

const base = z.object({ workspaceId: uuidSchema, back: z.string().optional() });
const withBoard = base.extend({ boardId: uuidSchema });
const withFolder = base.extend({ folderId: uuidSchema });

function fields(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string") out[key] = value;
  });
  return out;
}

function back(path: string | undefined, flag?: string): never {
  const target = safeNext(path);
  if (!flag) redirect(target);
  const url = new URL(target, "http://x");
  url.searchParams.set("fehler", flag);
  redirect(`${url.pathname}${url.search}`);
}

/** Parst das Formular und prüft, dass der Nutzer mindestens Mitglied (kein Gast) ist. */
async function prepare<T extends z.ZodType<z.infer<typeof base>>>(schema: T, formData: FormData) {
  const raw = fields(formData);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) back(raw.back, "eingabe");
  const data = parsed.data as z.infer<T>;
  const ctx = await requireRole({ workspaceId: data.workspaceId }, "member");
  return { data, ctx };
}

type Ctx = Awaited<ReturnType<typeof requireRole>>;

/**
 * Board-Rechte für Dashboard-Aktionen: Die Workspace-Rolle allein reicht nicht – es zählen die
 * effektive Board-Rolle (board_member) und die Workshop-Sperre wie auf dem Board selbst. Fremde,
 * unbekannte Boards und Vorlagen gelten als ungültige Eingabe.
 */
async function requireBoardRight(
  ctx: Ctx,
  data: { boardId: string; back?: string },
  action: DashboardBoardAction,
) {
  const found = await getBoard(db, ctx.workspace.id, data.boardId);
  if (!found || found.isTemplate) back(data.back, "eingabe");
  const role = effectiveBoardRole(
    ctx.role,
    await getBoardMemberRole(db, ctx.workspace.id, found.id, ctx.user.id),
  );
  if (!canManageBoard(role, found.locked, found.createdBy === ctx.user.id, action)) {
    back(data.back, "rechte");
  }
  return found;
}

const createSchema = base.extend({
  title: boardTitleSchema,
  folderId: uuidSchema.optional().or(z.literal("")),
  /** Startvorlage (Kennung) oder eigene Vorlage (Board-ID); leer = leeres Board */
  template: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .optional()
    .or(z.literal("")),
  templateId: uuidSchema.optional().or(z.literal("")),
});

export async function createBoardAction(formData: FormData) {
  const { data, ctx } = await prepare(createSchema, formData);
  const workspaceId = ctx.workspace.id;
  const id = crypto.randomUUID();
  let content: BoardContent | undefined;
  let copied = false;
  if (data.templateId) {
    const source = await getBoard(db, workspaceId, data.templateId);
    if (!source?.isTemplate || source.deletedAt) back(data.back, "eingabe");
    content = await copyBoardContent(workspaceId, source.id, id);
    copied = true;
  } else if (data.template) {
    const document = templateDocument(data.template);
    if (!document) back(data.back, "eingabe");
    content = { document };
  }
  try {
    await createBoard(db, {
      id,
      workspaceId,
      plan: ctx.workspace.plan,
      title: data.title,
      folderId: data.folderId || null,
      createdBy: ctx.user.id,
      content,
    });
  } catch (error) {
    if (copied) await discardCopiedFiles(workspaceId, id);
    if (error instanceof LimitError) back(data.back, "limit");
    throw error;
  }
  // Reichweitenmessung (ADR-006): Die Weiterleitung ist eine neue Seite; der Anker sagt dem Browser,
  // dass das Board gerade angelegt wurde (Art, nie Titel). Er erreicht nie den Server.
  const marker = matomoEnabled()
    ? createdMarker(data.templateId ? "eigene-vorlage" : data.template || "blank")
    : "";
  redirect(`/b/${id}${marker}`);
}

export async function deleteTemplateAction(formData: FormData) {
  const { data, ctx } = await prepare(base.extend({ templateId: uuidSchema }), formData);
  if (await deleteTemplate(db, ctx.workspace.id, data.templateId)) {
    await removeBoardAssets(ctx.workspace.id, data.templateId);
  }
  back(data.back);
}

export async function renameBoardAction(formData: FormData) {
  const { data, ctx } = await prepare(withBoard.extend({ title: boardTitleSchema }), formData);
  await requireBoardRight(ctx, data, "edit");
  await renameBoard(db, ctx.workspace.id, data.boardId, data.title);
  back(data.back);
}

export async function moveBoardAction(formData: FormData) {
  const { data, ctx } = await prepare(
    withBoard.extend({ folderId: uuidSchema.or(z.literal("")) }),
    formData,
  );
  await requireBoardRight(ctx, data, "edit");
  await moveBoard(db, ctx.workspace.id, data.boardId, data.folderId || null);
  back(data.back);
}

export async function trashBoardAction(formData: FormData) {
  const { data, ctx } = await prepare(withBoard, formData);
  await requireBoardRight(ctx, data, "delete");
  await trashBoard(db, ctx.workspace.id, data.boardId);
  back(data.back);
}

export async function restoreBoardAction(formData: FormData) {
  const { data, ctx } = await prepare(withBoard, formData);
  await requireBoardRight(ctx, data, "edit");
  try {
    await restoreBoard(db, ctx.workspace.id, ctx.workspace.plan, data.boardId);
  } catch (error) {
    if (error instanceof LimitError) back(data.back, "limit");
    throw error;
  }
  back(data.back);
}

export async function deleteBoardForeverAction(formData: FormData) {
  const { data, ctx } = await prepare(withBoard, formData);
  await requireBoardRight(ctx, data, "delete");
  // Dateien nur, wenn wirklich ein Board aus dem Papierkorb gelöscht wurde – nie die Bilder eines
  // aktiven Boards (der Pfad enthält die Workspace-ID).
  if (await deleteBoardForever(db, ctx.workspace.id, data.boardId)) {
    await removeBoardAssets(ctx.workspace.id, data.boardId);
  }
  back(data.back);
}

export async function toggleFavoriteAction(formData: FormData) {
  const raw = fields(formData);
  const parsed = withBoard.extend({ favorite: z.enum(["0", "1"]) }).safeParse(raw);
  if (!parsed.success) back(raw.back, "eingabe");
  // Favoriten sind persönlich – auch Gäste dürfen sie setzen.
  const ctx = await requireRole({ workspaceId: parsed.data.workspaceId }, "guest");
  await setFavorite(
    db,
    ctx.workspace.id,
    ctx.user.id,
    parsed.data.boardId,
    parsed.data.favorite === "1",
  );
  back(parsed.data.back);
}

export async function createFolderAction(formData: FormData) {
  const { data, ctx } = await prepare(base.extend({ name: folderNameSchema }), formData);
  const created = await createFolder(db, ctx.workspace.id, data.name);
  redirect(`/w/${ctx.workspace.slug}?ordner=${created.id}`);
}

export async function renameFolderAction(formData: FormData) {
  const { data, ctx } = await prepare(withFolder.extend({ name: folderNameSchema }), formData);
  await renameFolder(db, ctx.workspace.id, data.folderId, data.name);
  back(data.back);
}

export async function deleteFolderAction(formData: FormData) {
  const { data, ctx } = await prepare(withFolder, formData);
  await deleteFolder(db, ctx.workspace.id, data.folderId);
  redirect(`/w/${ctx.workspace.slug}`);
}
