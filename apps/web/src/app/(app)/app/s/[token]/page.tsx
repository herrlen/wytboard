import Link from "next/link";
import { GuestBoard } from "@/canvas/guest-board";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { LocaleCorner } from "@/components/locale-corner";
import { shareLinkFor } from "@/lib/api-authz";
import { env } from "@/lib/env";

const debugAllowed = process.env.NODE_ENV !== "production" || process.env.E2E === "1";

export const metadata = { robots: { index: false, follow: false } };

/** Board über einen Share-Link öffnen – ohne Account. */
export default async function SharedBoardPage({ params }: { params: Promise<{ token: string }> }) {
  const t = await getT();
  const { token } = await params;
  const found = await shareLinkFor(decodeURIComponent(token));
  if (!found) {
    return (
      <main className="relative mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
        <LocaleCorner />
        <h1 className="text-xl font-semibold">{t("guest.title")}</h1>
        <p role="alert" className={ui.notice}>
          {t("guest.invalid")}
        </p>
        <Link href="/login" className={ui.buttonSecondary}>
          {t("guest.toLogin")}
        </Link>
      </main>
    );
  }
  return (
    <GuestBoard
      token={decodeURIComponent(token)}
      boardId={found.board.id}
      title={found.board.title}
      role={found.link.role}
      syncUrl={env.NEXT_PUBLIC_SYNC_URL}
      testHook={debugAllowed}
    />
  );
}
