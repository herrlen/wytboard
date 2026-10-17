"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createWorkspaceWithOwner, joinWorkspaceByDomain } from "@wytboard/db";
import { onboardingSchema, uuidSchema } from "@wytboard/shared";
import { findTemplate } from "@wytboard/templates";
import { getRequestLocale } from "@/i18n/server";
import { auth } from "@/lib/auth";
import { notifyAdminsOfDomainJoin } from "@/lib/domain-join-mail";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function createWorkspaceAction(formData: FormData) {
  const user = await requireUser("/onboarding");
  const parsed = onboardingSchema.safeParse({
    name: formData.get("name"),
    workspaceName: formData.get("workspaceName"),
  });
  // eigen=1: nach einem Fehler wieder das Formular, nicht das Beitrittsangebot
  if (!parsed.success) redirect("/onboarding?fehler=1&eigen=1");
  // Über Better Auth, damit auch die zwischengespeicherte Sitzung (Cookie-Cache) den Namen kennt –
  // sonst zeigen Kopfzeile, Präsenz und Sticky-Autor bis zu 5 Minuten den alten Namen.
  if (parsed.data.name !== user.name) {
    await auth.api.updateUser({ body: { name: parsed.data.name }, headers: await headers() });
  }
  const created = await createWorkspaceWithOwner(db, {
    name: parsed.data.workspaceName,
    userId: user.id,
  });
  // Kam die Person über „Vorlage verwenden“, öffnet der Picker mit dieser Vorlage
  const vorlage = String(formData.get("vorlage") ?? "");
  redirect(
    `/w/${created.slug}${findTemplate(vorlage) ? `?vorlage=${encodeURIComponent(vorlage)}` : ""}`,
  );
}

/** Nur Vorlagen-Slugs, die es gibt, gehen in die Weiterleitung. */
function withTemplate(path: string, vorlage: unknown) {
  const slug = String(vorlage ?? "");
  return findTemplate(slug) ? `${path}?vorlage=${encodeURIComponent(slug)}` : path;
}

/**
 * Beitritt über die Firmen-Domain (ADR-002): nur nach Klick, mit bestätigter Adresse und
 * Passwort (requireUser). Ob der Workspace die Domain noch beansprucht, prüft die Datenbank in
 * derselben Transaktion wie den Beitritt – die Workspace-ID aus dem Formular allein reicht nie.
 */
export async function joinByDomainAction(formData: FormData) {
  const user = await requireUser("/onboarding");
  const workspaceId = uuidSchema.safeParse(formData.get("workspaceId"));
  const joined =
    workspaceId.success && user.emailVerified
      ? await joinWorkspaceByDomain(db, {
          workspaceId: workspaceId.data,
          userId: user.id,
          email: user.email,
        })
      : null;
  if (!joined) redirect("/onboarding?fehler=beitritt&beitreten=1");
  console.info("workspace joined by domain", { workspaceId: workspaceId.data });
  if (joined.joined) {
    const locale = await getRequestLocale();
    const person = { name: user.name, email: user.email };
    // Nach der Antwort: Die Weiterleitung wartet nicht auf den Mailserver
    after(() =>
      notifyAdminsOfDomainJoin(workspaceId.data!, joined, person, locale).catch(() => {
        console.error("domain join mails failed");
      }),
    );
  }
  redirect(withTemplate(`/w/${joined.slug}`, formData.get("vorlage")));
}
