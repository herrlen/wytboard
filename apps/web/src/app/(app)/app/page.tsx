import { redirect } from "next/navigation";
import { listWorkspacesForUser } from "@wytboard/db";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export default async function AppHome() {
  const user = await requireUser();
  const workspaces = await listWorkspacesForUser(db, user.id);
  // Gesperrte Workspaces (ADR-003) nur, wenn es keinen anderen gibt
  const first = workspaces.find((m) => !m.workspace.lockedAt) ?? workspaces[0];
  redirect(first ? `/w/${first.workspace.slug}` : "/onboarding");
}
