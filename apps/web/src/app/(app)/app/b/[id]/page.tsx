import { notFound } from "next/navigation";
import { uuidSchema } from "@wytboard/shared";
import { BoardScreen } from "@/canvas/board-screen";
import { t } from "@/i18n";
import { requireBoard } from "@/lib/authz";
import { env } from "@/lib/env";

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
  const { board, workspace, boardRole, user } = await requireBoard(id);
  const bench = debugAllowed ? Number((await searchParams).bench) : NaN;

  return (
    <BoardScreen
      boardId={board.id}
      title={board.title}
      workspace={{ slug: workspace.slug, name: workspace.name }}
      user={{ id: user.id, name: user.name || t("board.memberFallback") }}
      role={boardRole}
      syncUrl={env.NEXT_PUBLIC_SYNC_URL}
      bench={Number.isInteger(bench) && bench > 0 ? Math.min(bench, BENCH_MAX) : undefined}
      testHook={debugAllowed}
    />
  );
}
