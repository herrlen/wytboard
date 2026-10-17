"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteWorkspaceForAdmin, setWorkspaceLockedForAdmin } from "@wytboard/db";
import { uuidSchema } from "@wytboard/shared";
import { removeWorkspaceAssets } from "@/lib/assets";
import { db } from "@/lib/db";
import { requireSuperadmin } from "@/lib/superadmin";

// Betreiber-Aktionen werden protokolliert – nur IDs, keine Namen, Adressen oder Inhalte (Regel 5).
const audit = (action: string, by: string, workspaceId: string) =>
  console.info(`superadmin: ${action}`, { by, workspaceId });

/** Zurück zur Übersicht mit Suche und Seite, plus Hinweis. */
function back(formData: FormData, notice: string): never {
  const params = new URLSearchParams();
  const q = String(formData.get("q") ?? "").slice(0, 100);
  const page = String(formData.get("page") ?? "");
  if (q) params.set("q", q);
  if (/^\d{1,6}$/.test(page) && page !== "1") params.set("page", page);
  params.set("hinweis", notice);
  redirect(`/admin?${params}`);
}

export async function setLockedAction(formData: FormData) {
  const user = await requireSuperadmin();
  const id = uuidSchema.safeParse(formData.get("workspaceId"));
  if (!id.success) back(formData, "fehler");
  const locked = formData.get("locked") === "on";
  if (await setWorkspaceLockedForAdmin(db, id.data, locked)) {
    audit(locked ? "lock" : "unlock", user.id, id.data);
  }
  revalidatePath("/admin");
  back(formData, locked ? "gesperrt" : "entsperrt");
}

export async function deleteWorkspaceAction(formData: FormData) {
  const user = await requireSuperadmin();
  const id = uuidSchema.safeParse(formData.get("workspaceId"));
  if (!id.success) back(formData, "fehler");
  const confirm = String(formData.get("confirm") ?? "").trim();
  const ok = await deleteWorkspaceForAdmin(db, id.data, confirm);
  if (ok) {
    audit("delete", user.id, id.data);
    // Dateien (Bilder, Vorschaubilder) liegen unter ASSETS_DIR/<workspaceId>/ – mit weg.
    await removeWorkspaceAssets(id.data).catch(() =>
      console.warn("superadmin: asset cleanup failed", { workspaceId: id.data }),
    );
  }
  revalidatePath("/admin");
  back(formData, ok ? "geloescht" : "slug");
}
