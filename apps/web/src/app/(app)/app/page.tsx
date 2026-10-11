import { redirect } from "next/navigation";
import { listWorkspacesForUser } from "@wytboard/db";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export default async function AppHome() {
  const user = await requireUser();
  const [first] = await listWorkspacesForUser(db, user.id);
  redirect(first ? `/w/${first.workspace.slug}` : "/onboarding");
}
