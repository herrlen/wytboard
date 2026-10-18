import { z } from "zod";
import { TECH_LIMITS } from "./limits.js";
import { workspaceRoleSchema } from "./roles.js";

/** Zod-Schemas für Formulare – im Client und auf dem Server identisch (CLAUDE.md, Regel 2). */
export const workspaceNameSchema = z.string().trim().min(2).max(TECH_LIMITS.workspaceNameMaxLength);
export const userNameSchema = z.string().trim().min(1).max(80);
export const boardTitleSchema = z.string().trim().min(1).max(TECH_LIMITS.boardTitleMaxLength);
export const folderNameSchema = z.string().trim().min(1).max(TECH_LIMITS.folderNameMaxLength);
export const uuidSchema = z.uuid();
export const emailSchema = z.email().transform((v) => v.trim().toLowerCase());

/**
 * Passwort: nur Länge (10–128), keine Zusammensetzungsregeln. Nie trimmen – Leerzeichen zählen mit.
 * Die Fehlermeldung ist ein Schlüssel; die Oberfläche übersetzt ihn.
 */
export const passwordSchema = z
  .string()
  .min(TECH_LIMITS.passwordMinLength, "tooShort")
  .max(TECH_LIMITS.passwordMaxLength, "tooLong");

/** Eingabe für ein bestehendes Passwort (Anmeldung, Wechsel): nur Obergrenze, keine Regeln. */
export const currentPasswordSchema = z
  .string()
  .min(1, "required")
  .max(TECH_LIMITS.passwordMaxLength, "tooLong");

const confirmed = <T extends { password: string; confirm: string }>(data: T) =>
  data.password === data.confirm;

/** Passwort festlegen bzw. per Link neu setzen: zweimal eingeben. */
export const setPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine(confirmed, { path: ["confirm"], message: "mismatch" });

/** Passwort ändern in den Einstellungen: aktuelles + neues (zweimal). */
export const changePasswordSchema = z
  .object({ currentPassword: currentPasswordSchema, password: passwordSchema, confirm: z.string() })
  .refine(confirmed, { path: ["confirm"], message: "mismatch" })
  .refine((d) => d.password !== d.currentPassword, { path: ["password"], message: "same" });

export const passwordLoginSchema = z.object({
  email: emailSchema,
  password: currentPasswordSchema,
});

/**
 * Registrierung (Name, E-Mail, Passwort). Ein Konto entsteht erst nach dem Bestätigungslink
 * (ADR-005); `next` ist das Rücksprungziel und wird serverseitig zusätzlich mit `safeNext` geprüft.
 */
export const registerSchema = z.object({
  name: userNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

/** Bestätigungsseite: Token aus dem Link und das bei der Registrierung gewählte Passwort. */
export const confirmRegistrationSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  password: currentPasswordSchema,
});

/** Fehlerschlüssel eines Passwort-Formulars (siehe Messages `password.errors.*`). */
export type PasswordErrorKey = "tooShort" | "tooLong" | "required" | "mismatch" | "same";

export const onboardingSchema = z.object({
  name: userNameSchema,
  workspaceName: workspaceNameSchema,
});

export const inviteSchema = z.object({
  workspaceId: uuidSchema,
  emails: z
    .string()
    .transform((raw) =>
      raw
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    )
    .pipe(z.array(z.email()).min(1).max(TECH_LIMITS.invitesPerRequest)),
  role: workspaceRoleSchema.exclude(["owner"]),
});
