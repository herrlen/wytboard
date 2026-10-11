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
