"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createWorkspaceWithOwner } from "@wytboard/db";
import { onboardingSchema } from "@wytboard/shared";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function createWorkspaceAction(formData: FormData) {
  const user = await requireUser("/onboarding");
  const parsed = onboardingSchema.safeParse({
    name: formData.get("name"),
    workspaceName: formData.get("workspaceName"),
  });
  if (!parsed.success) redirect("/onboarding?fehler=1");
  // Über Better Auth, damit auch die zwischengespeicherte Sitzung (Cookie-Cache) den Namen kennt –
  // sonst zeigen Kopfzeile, Präsenz und Sticky-Autor bis zu 5 Minuten den alten Namen.
  if (parsed.data.name !== user.name) {
    await auth.api.updateUser({ body: { name: parsed.data.name }, headers: await headers() });
  }
  const created = await createWorkspaceWithOwner(db, {
    name: parsed.data.workspaceName,
    userId: user.id,
  });
  redirect(`/w/${created.slug}`);
}
