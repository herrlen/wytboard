import Link from "next/link";
import { notFound } from "next/navigation";
import { uuidSchema } from "@wytboard/shared";
import { BoardCanvas } from "@/canvas/board-canvas";
import { t } from "@/i18n";
import { requireBoard } from "@/lib/authz";
import { ui } from "@/components/ui";

/** Benchmark und Test-Hook nur lokal bzw. in E2E-Läufen, nie im Live-Betrieb. */
const debugAllowed = process.env.NODE_ENV !== "production" || process.env.E2E === "1";
const BENCH_MAX = 20_000;

export default async function BoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ bench?: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const { board, workspace, role } = await requireBoard(id);
  const bench = debugAllowed ? Number((await searchParams).bench) : NaN;

  return (
    <div className="flex h-dvh flex-col bg-surface-muted">
      <header className="flex items-center gap-4 border-b border-border bg-surface px-4 py-2">
        <Link href={`/w/${workspace.slug}`} className={ui.buttonGhost}>
          ← {t("board.backToDashboard")}
        </Link>
        <h1 className="font-medium">{board.title}</h1>
        <span className="text-sm text-text-muted">{workspace.name}</span>
      </header>
      <main className="min-h-0 flex-1">
        <BoardCanvas
          // Gäste nur lesend, bis Sprint 3 die Board-Rollen bringt
          readonly={role === "guest"}
          bench={Number.isInteger(bench) && bench > 0 ? Math.min(bench, BENCH_MAX) : undefined}
          testHook={debugAllowed}
        />
      </main>
    </div>
  );
}
