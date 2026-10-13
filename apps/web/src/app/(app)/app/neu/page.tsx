import { redirect } from "next/navigation";
import { listWorkspacesForUser } from "@wytboard/db";
import { findTemplate } from "@wytboard/templates";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

/**
 * Einstieg „Vorlage verwenden“ von wytboard.com: über Login und ggf. Workspace-Anlage zum
 * Vorlagen-Picker, in dem die Vorlage vorausgewählt ist.
 */
export default async function NewFromTemplate({
  searchParams,
}: {
  searchParams: Promise<{ vorlage?: string }>;
}) {
  const { vorlage } = await searchParams;
  const slug = vorlage && findTemplate(vorlage) ? vorlage : null;
  const query = slug ? `?vorlage=${encodeURIComponent(slug)}` : "";
  const user = await requireUser(`/neu${query}`);
  const [first] = await listWorkspacesForUser(db, user.id);
  redirect(first ? `/w/${first.workspace.slug}${query}` : `/onboarding${query}`);
}
