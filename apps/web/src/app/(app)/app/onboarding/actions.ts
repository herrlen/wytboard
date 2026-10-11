"use server";

import { redirect } from "next/navigation";
import { createWorkspaceWithOwner, setUserName } from "@wytboard/db";
import { onboardingSchema } from "@wytboard/shared";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function createWorkspaceAction(formData: FormData) {
  const user = await requireUser("/onboarding");
  const parsed = onboardingSchema.safeParse({
    name: formData.get("name"),
    workspaceName: formData.get("workspaceName"),
  });
  if (!parsed.success) redirect("/onboarding?fehler=1");
  if (parsed.data.name !== user.name) await setUserName(db, user.id, parsed.data.name);
  const created = await createWorkspaceWithOwner(db, {
    name: parsed.data.workspaceName,
    userId: user.id,
  });
  redirect(`/w/${created.slug}`);
}
