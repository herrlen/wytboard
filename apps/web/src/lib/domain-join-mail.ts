import { listMembers, type DomainJoin } from "@wytboard/db";
import { hasWorkspaceRole } from "@wytboard/shared";
import { translator, type Locale } from "@/i18n";
import { db } from "./db";
import { env } from "./env";
import { buttonMail, sendMail } from "./mail";

/**
 * Beitritt über die Firmen-Domain (ADR-002): Owner und Admins des Workspaces erfahren per Mail,
 * wer neu dazugekommen ist – die Domain allein beweist nicht, dass die Person ins Team gehört.
 * Fehler beim Versand blockieren den Beitritt nicht. Protokoll nur mit Anzahl (Regel 5).
 */
export async function notifyAdminsOfDomainJoin(
  workspaceId: string,
  join: DomainJoin,
  person: { name: string; email: string },
  locale: Locale,
): Promise<void> {
  const admins = (await listMembers(db, workspaceId)).filter((m) =>
    hasWorkspaceRole(m.role, "admin"),
  );
  const t = translator(locale);
  const vars = {
    name: person.name,
    email: person.email,
    domain: join.domain,
    workspace: join.name,
  };
  let sent = 0;
  for (const admin of admins) {
    try {
      await sendMail({
        to: admin.email,
        subject: t("members.domain.joinMail.subject", vars),
        ...buttonMail({
          heading: t("members.domain.joinMail.heading", vars),
          intro: t("members.domain.joinMail.intro", vars),
          button: t("members.domain.joinMail.button"),
          url: `${env.APP_URL}/w/${join.slug}/mitglieder`,
          outro: t("members.domain.joinMail.outro"),
          lang: locale,
        }),
      });
      sent++;
    } catch {
      // Einzelne Fehler blockieren nichts
    }
  }
  console.info("domain join mails sent", { workspaceId, count: sent, of: admins.length });
}
