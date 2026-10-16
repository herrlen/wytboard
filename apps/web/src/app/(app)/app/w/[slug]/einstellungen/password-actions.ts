"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { changePasswordSchema, TECH_LIMITS } from "@wytboard/shared";
import { auth } from "@/lib/auth";
import { asPasswordError, type PasswordError } from "@/lib/password-errors";
import { allow } from "@/lib/rate-limit";
import { requireUser } from "@/lib/session";

/**
 * Passwort gehört der Person, nicht dem Workspace: Die Aktionen prüfen nur die eigene Anmeldung
 * (requireUser) und ändern nie etwas an einem fremden Konto.
 */
export interface ChangePasswordState {
  error?: PasswordError;
  ok?: boolean;
}

function isApiError(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "body" in error &&
    (error as { body?: { code?: string } }).body?.code === code
  );
}

/** Aktuelles + neues Passwort; beendet alle anderen Sitzungen dieser Person. */
export async function changePasswordAction(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const user = await requireUser();
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: asPasswordError(parsed.error.issues[0]?.message) };
  if (
    !allow(
      `pw-change:${user.id}`,
      TECH_LIMITS.passwordChangesPerUser,
      TECH_LIMITS.authAttemptWindowMs,
    )
  )
    return { error: "rateLimit" };

  try {
    await auth.api.changePassword({
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.password,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
  } catch (error) {
    if (isApiError(error, "INVALID_PASSWORD")) return { error: "wrongCurrent" };
    return { error: "generic" };
  }
  return { ok: true };
}

/** Link zum Zurücksetzen an die eigene Adresse – nie an eine eingegebene. */
export async function requestPasswordResetAction(formData: FormData) {
  const user = await requireUser();
  const slug = String(formData.get("slug") ?? "");
  const back = `/w/${encodeURIComponent(slug)}/einstellungen`;
  if (
    !allow(
      `pw-reset-settings:${user.id}`,
      TECH_LIMITS.passwordResetMailsPerEmail,
      TECH_LIMITS.authAttemptWindowMs,
    )
  )
    redirect(`${back}?fehler=passwort-rate#passwort`);
  try {
    await auth.api.requestPasswordReset({ body: { email: user.email }, headers: await headers() });
  } catch {
    redirect(`${back}?fehler=passwort-rate#passwort`);
  }
  redirect(`${back}?gespeichert=passwort-link#passwort`);
}
