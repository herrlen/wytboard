"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { listWorkspacesForUser } from "@wytboard/db";
import { setPasswordSchema } from "@wytboard/shared";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { asPasswordError, type PasswordError } from "@/lib/password-errors";
import { hasPassword, requireSession, safeNext } from "@/lib/session";

/**
 * Ziel nach dem Festlegen. „/“ nicht direkt: Eine Server Action rendert ihr Redirect-Ziel ohne den
 * Host-Proxy – „/“ wäre dann die Marketing-Startseite statt der App.
 */
async function target(next: string, userId: string): Promise<string> {
  if (next !== "/") return next;
  const [first] = await listWorkspacesForUser(db, userId);
  return first ? `/w/${first.workspace.slug}` : "/onboarding";
}

export interface SetPasswordState {
  error?: PasswordError;
}

/**
 * Erstes Passwort festlegen (nach Magic Link, Einladung oder Google). Ein vorhandenes Passwort wird
 * hier nie überschrieben – dafür gibt es „Passwort ändern“ (mit dem aktuellen Passwort).
 */
export async function setPasswordAction(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const next = safeNext(String(formData.get("next") ?? ""));
  const session = await requireSession("/passwort-festlegen");
  if (await hasPassword(session.user.id)) redirect(await target(next, session.user.id));

  const parsed = setPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: asPasswordError(parsed.error.issues[0]?.message) };

  try {
    await auth.api.setPassword({
      body: { newPassword: parsed.data.password },
      headers: await headers(),
    });
  } catch {
    // Keine Details ins Log – weder Adresse noch Passwort.
    return { error: "generic" };
  }
  redirect(await target(next, session.user.id));
}
