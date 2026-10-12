import { notFound } from "next/navigation";
import { uuidSchema } from "@wytboard/shared";
import { BoardScreen } from "@/canvas/board-screen";
import { requireBoard } from "@/lib/authz";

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
  const { board, workspace, role, user } = await requireBoard(id);
  const bench = debugAllowed ? Number((await searchParams).bench) : NaN;

  return (
    <BoardScreen
      boardId={board.id}
      title={board.title}
      workspace={{ slug: workspace.slug, name: workspace.name }}
      userName={user.name || user.email}
      // Gäste nur lesend, bis Sprint 3 die Board-Rollen bringt
      readonly={role === "guest"}
      bench={Number.isInteger(bench) && bench > 0 ? Math.min(bench, BENCH_MAX) : undefined}
      testHook={debugAllowed}
    />
  );
}
