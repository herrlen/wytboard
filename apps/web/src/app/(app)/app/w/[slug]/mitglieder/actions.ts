"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  claimWorkspaceDomain,
  countOwners,
  createInvitations,
  findMembership,
  releaseWorkspaceDomain,
  removeMember,
  revokeInvitation,
  setMemberRole,
} from "@wytboard/db";
import { assignableRoles, inviteSchema, uuidSchema, workspaceRoleSchema } from "@wytboard/shared";
import { getLocale, getT } from "@/i18n/server";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { buttonMail, sendMail } from "@/lib/mail";
import { allowsNewAccount } from "@/lib/company-email";
import { allow } from "@/lib/rate-limit";
import { hashToken, newToken } from "@/lib/tokens";

function membersPath(slug: string, params?: Record<string, string>) {
  const query = params ? `?${new URLSearchParams(params)}` : "";
  return `/w/${slug}/mitglieder${query}`;
}

export async function inviteAction(formData: FormData) {
  const parsed = inviteSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    emails: formData.get("emails"),
    role: formData.get("role"),
  });
  if (!parsed.success) {
    const ws = uuidSchema.safeParse(formData.get("workspaceId"));
    if (!ws.success) redirect("/");
    const ctx = await requireRole({ workspaceId: ws.data }, "admin");
    redirect(membersPath(ctx.workspace.slug, { fehler: "eingabe" }));
  }
  const ctx = await requireRole({ workspaceId: parsed.data.workspaceId }, "admin");
  if (!assignableRoles(ctx.role).includes(parsed.data.role)) {
    redirect(membersPath(ctx.workspace.slug, { fehler: "eingabe" }));
  }
  // Nur Firmen-Adressen (ADR-007): Freemail-Adressen lehnt die ganze Eingabe ab und nennt sie
  const freemail = parsed.data.emails.filter((email) => !allowsNewAccount(email));
  if (freemail.length > 0) {
    redirect(membersPath(ctx.workspace.slug, { fehler: "freemail", adressen: freemail.join(",") }));
  }
  if (!allow(`invite:${ctx.workspace.id}`, 100, 60 * 60 * 1000)) {
    redirect(membersPath(ctx.workspace.slug, { fehler: "rate" }));
  }

  const tokens = new Map(parsed.data.emails.map((email) => [email, newToken()]));
  const { invited, alreadyMembers } = await createInvitations(db, {
    workspaceId: ctx.workspace.id,
    role: parsed.data.role,
    invitedBy: ctx.user.id,
    invites: [...tokens].map(([email, token]) => ({ email, tokenHash: hashToken(token) })),
  });

  // Sprache der Mail: die der einladenden Person (die der Eingeladenen kennen wir nicht)
  const t = await getT();
  const lang = await getLocale();
  // Mails erst nach dem Commit, damit kein Link auf eine nicht gespeicherte Einladung zeigt.
  const vars = { inviter: ctx.user.name, workspace: ctx.workspace.name };
  for (const email of invited) {
    await sendMail({
      to: email,
      subject: t("members.mail.subject", vars),
      ...buttonMail({
        heading: t("members.mail.heading", vars),
        intro: t("members.mail.intro", vars),
        button: t("members.mail.button"),
        url: `${env.APP_URL}/invite/${tokens.get(email)}`,
        outro: t("members.mail.outro"),
        lang,
      }),
    });
  }
  console.info("invitations sent", { workspaceId: ctx.workspace.id, count: invited.length });

  const params: Record<string, string> = {};
  if (invited.length) params.eingeladen = invited.join(",");
  if (alreadyMembers.length) params.mitglied = alreadyMembers.join(",");
  redirect(membersPath(ctx.workspace.slug, params));
}

const memberForm = z.object({ workspaceId: uuidSchema, userId: z.string().min(1) });

/** Owner dürfen nur von Ownern geändert werden; der letzte Owner bleibt immer erhalten. */
async function guardTarget(workspaceId: string, userId: string) {
  const ctx = await requireRole({ workspaceId }, "admin");
  const target = await findMembership(db, { workspaceId }, userId);
  if (!target) redirect(membersPath(ctx.workspace.slug));
  if (target.role === "owner" && ctx.role !== "owner") {
    redirect(membersPath(ctx.workspace.slug, { fehler: "eingabe" }));
  }
  if (target.role === "owner" && (await countOwners(db, workspaceId)) <= 1) {
    redirect(membersPath(ctx.workspace.slug, { fehler: "owner" }));
  }
  return ctx;
}

export async function changeRoleAction(formData: FormData) {
  const parsed = memberForm
    .extend({ role: workspaceRoleSchema })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/");
  const { workspaceId, userId, role } = parsed.data;
  const ctx = await requireRole({ workspaceId }, "admin");
  if (!assignableRoles(ctx.role).includes(role)) {
    redirect(membersPath(ctx.workspace.slug, { fehler: "eingabe" }));
  }
  const target = await findMembership(db, { workspaceId }, userId);
  // Hochstufen zum Owner ist unkritisch; nur Herabstufen braucht den Owner-Schutz.
  if (target?.role === "owner" && role !== "owner") await guardTarget(workspaceId, userId);
  await setMemberRole(db, workspaceId, userId, role);
  redirect(membersPath(ctx.workspace.slug));
}

export async function removeMemberAction(formData: FormData) {
  const parsed = memberForm.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/");
  const ctx = await guardTarget(parsed.data.workspaceId, parsed.data.userId);
  await removeMember(db, ctx.workspace.id, parsed.data.userId);
  redirect(membersPath(ctx.workspace.slug));
}

export async function revokeInvitationAction(formData: FormData) {
  const parsed = z
    .object({ workspaceId: uuidSchema, invitationId: uuidSchema })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/");
  const ctx = await requireRole({ workspaceId: parsed.data.workspaceId }, "admin");
  await revokeInvitation(db, ctx.workspace.id, parsed.data.invitationId);
  redirect(membersPath(ctx.workspace.slug));
}

/**
 * „Kollegen mit @firma.de dürfen beitreten“ (ADR-002). Einschalten beansprucht die Domain der
 * eigenen Adresse – nur Owner/Admin, nie Freemail, je Domain ein Workspace. Ist schon eine Domain
 * gesetzt (evtl. von einem anderen Admin), bleibt sie. Ausschalten löscht sie.
 */
export async function setDomainJoinAction(formData: FormData) {
  const ws = uuidSchema.safeParse(formData.get("workspaceId"));
  if (!ws.success) redirect("/");
  const ctx = await requireRole({ workspaceId: ws.data }, "admin");
  if (formData.get("enabled") !== "on") {
    await releaseWorkspaceDomain(db, ctx.workspace.id);
    redirect(membersPath(ctx.workspace.slug, { domain: "aus" }));
  }
  if (ctx.workspace.domain) redirect(membersPath(ctx.workspace.slug, { domain: "an" }));
  // Nur mit bestätigter Adresse: sonst beanspruchte jemand eine Domain, die er nie empfangen hat
  if (!ctx.user.emailVerified) {
    redirect(membersPath(ctx.workspace.slug, { fehler: "domain-unverified" }));
  }
  const result = await claimWorkspaceDomain(db, ctx.workspace.id, ctx.user.email);
  if (!result.ok) redirect(membersPath(ctx.workspace.slug, { fehler: `domain-${result.reason}` }));
  console.info("workspace domain claimed", { workspaceId: ctx.workspace.id });
  redirect(membersPath(ctx.workspace.slug, { domain: "an" }));
}
