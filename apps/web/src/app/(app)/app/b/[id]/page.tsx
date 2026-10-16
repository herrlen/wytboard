import { notFound } from "next/navigation";
import { listMembers } from "@wytboard/db";
import { hasWorkspaceRole, limitsFor, uuidSchema } from "@wytboard/shared";
import { BoardScreen } from "@/canvas/board-screen";
import { getT } from "@/i18n/server";
import { requireBoard } from "@/lib/authz";
import { db } from "@/lib/db";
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
  const t = await getT();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const { board, workspace, boardRole, user, role } = await requireBoard(id);
  // Nur ID → Name (keine E-Mail-Adressen) – für den Autor auf Stickies
  const members = await listMembers(db, workspace.id);
  const authors = Object.fromEntries(
    members.map((m) => [m.userId, m.name || t("board.memberFallback")]),
  );
  const bench = debugAllowed ? Number((await searchParams).bench) : NaN;

  return (
    <BoardScreen
      boardId={board.id}
      title={board.title}
      workspace={{ slug: workspace.slug, name: workspace.name }}
      user={{ id: user.id, name: user.name || t("board.memberFallback") }}
      role={boardRole}
      syncUrl={env.NEXT_PUBLIC_SYNC_URL}
      authors={authors}
      canSaveTemplate={hasWorkspaceRole(role, "member")}
      pdfExport={limitsFor(workspace.plan).pdfExport}
      versions={limitsFor(workspace.plan).versionRetentionDays !== 0}
      bench={Number.isInteger(bench) && bench > 0 ? Math.min(bench, BENCH_MAX) : undefined}
      testHook={debugAllowed}
    />
  );
}
