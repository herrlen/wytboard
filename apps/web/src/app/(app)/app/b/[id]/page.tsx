import Link from "next/link";
import { notFound } from "next/navigation";
import { uuidSchema } from "@wytboard/shared";
import { t } from "@/i18n";
import { requireBoard } from "@/lib/authz";
import { ui } from "@/components/ui";

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const { board, workspace } = await requireBoard(id);

  return (
    <div className="flex min-h-dvh flex-col bg-surface-muted">
      <header className="flex items-center gap-4 border-b border-border bg-surface px-4 py-2">
        <Link href={`/w/${workspace.slug}`} className={ui.buttonGhost}>
          ← {t("board.backToDashboard")}
        </Link>
        <h1 className="font-medium">{board.title}</h1>
        <span className="text-sm text-text-muted">{workspace.name}</span>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <p className={ui.notice}>{t("board.placeholder")}</p>
      </main>
    </div>
  );
}
