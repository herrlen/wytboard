import type { Metadata } from "next";
import Link from "next/link";
import { ADMIN_PAGE_SIZE, listWorkspacesForAdmin, platformTotalsForAdmin } from "@wytboard/db";
import { LegalLinks } from "@/components/legal-links";
import { ui } from "@/components/ui";
import { intlLocale } from "@/i18n/config";
import { getLocale, getT } from "@/i18n/server";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { requireSuperadmin } from "@/lib/superadmin";
import { deleteWorkspaceAction, setLockedAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("admin.title"), robots: { index: false, follow: false } };
}

type Search = { q?: string; page?: string; hinweis?: string };

const NOTICES = {
  geloescht: { key: "admin.deleted", alert: false },
  slug: { key: "admin.deleteMismatch", alert: true },
  gesperrt: { key: "admin.lockedDone", alert: false },
  entsperrt: { key: "admin.unlockedDone", alert: false },
  fehler: { key: "admin.invalid", alert: true },
} as const;

const focus = "focus-visible:outline-2 focus-visible:outline-brand";

/**
 * Betreiber-Übersicht (ADR-003): nur für SUPERADMIN_EMAILS, alle anderen sehen 404.
 * Kennzahlen und Owner-Kontakt je Workspace – nie Board-Inhalte.
 */
export default async function AdminPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireSuperadmin();
  const [t, locale, search] = await Promise.all([getT(), getLocale(), searchParams]);
  const lc = intlLocale(locale);
  const num = (n: number) => n.toLocaleString(lc);
  const date = (d: Date | null) => (d ? formatDate(d, locale) : t("admin.none"));
  const bytes = (n: number) =>
    n >= 1024 * 1024
      ? `${(n / 1024 / 1024).toLocaleString(lc, { maximumFractionDigits: 1 })} MB`
      : `${Math.round(n / 1024).toLocaleString(lc)} KB`;

  const q = (search.q ?? "").trim().slice(0, 100);
  const page = Math.min(100_000, Math.max(1, Number.parseInt(search.page ?? "1", 10) || 1));
  const [{ total, rows }, totals] = await Promise.all([
    listWorkspacesForAdmin(db, { q, page }),
    platformTotalsForAdmin(db),
  ]);
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const pageHref = (p: number) =>
    `/admin?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  const notice =
    search.hinweis && search.hinweis in NOTICES
      ? NOTICES[search.hinweis as keyof typeof NOTICES]
      : null;
  const tiles = [
    { label: t("admin.workspaces"), value: totals.workspaces },
    { label: t("admin.users"), value: totals.users },
    { label: t("admin.boards"), value: totals.boards },
    { label: t("admin.active7d"), value: totals.activeUsers7d },
  ];
  const columns = [
    t("admin.colWorkspace"),
    t("admin.colPlan"),
    t("admin.colOwner"),
    t("admin.colMembers"),
    t("admin.colBoards"),
    t("admin.colStorage"),
    t("admin.colAi"),
    t("admin.colActivity"),
    t("admin.colCreated"),
    t("admin.colActions"),
  ];
  // Suche und Seite bleiben nach einer Aktion erhalten
  const keep = (
    <>
      <input type="hidden" name="q" value={q} />
      <input type="hidden" name="page" value={String(page)} />
    </>
  );

  return (
    <main className="min-h-dvh bg-surface-muted">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold">{t("admin.title")}</h1>
            <p className="mt-1 text-sm text-text-muted">{t("admin.intro")}</p>
          </div>
          <Link href="/" className={`rounded-ui text-sm text-brand underline ${focus}`}>
            {t("admin.back")}
          </Link>
        </header>

        {notice ? (
          <p role={notice.alert ? "alert" : "status"} className={ui.notice}>
            {t(notice.key)}
          </p>
        ) : null}

        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className={`p-4 ${ui.card}`}>
              <dt className="text-sm text-text-muted">{tile.label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{num(tile.value)}</dd>
            </div>
          ))}
        </dl>

        <form role="search" action="/admin" className="flex flex-wrap items-center gap-2">
          <label htmlFor="admin-q" className="sr-only">
            {t("admin.searchLabel")}
          </label>
          <input
            id="admin-q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={100}
            placeholder={t("admin.searchPlaceholder")}
            className={`max-w-md flex-1 ${ui.input}`}
          />
          <button type="submit" className={ui.button}>
            {t("admin.search")}
          </button>
          <span className="text-sm text-text-muted" aria-live="polite">
            {total === 1 ? t("admin.resultsOne") : t("admin.results", { count: num(total) })}
          </span>
        </form>

        <div className={`overflow-x-auto ${ui.card}`}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{t("admin.tableCaption")}</caption>
            <thead className="border-b border-border text-text-muted">
              <tr>
                {columns.map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id} className="border-b border-border align-top last:border-0">
                  <th scope="row" className="px-3 py-2 font-medium">
                    <span className="block">{w.name}</span>
                    <span className="block font-mono text-xs font-normal text-text-muted">
                      /{w.slug}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1 text-xs font-normal">
                      <span className="rounded-ui border border-border px-1.5 py-0.5 text-text-muted">
                        {w.domain ?? t("admin.noDomain")}
                      </span>
                      {w.lockedAt ? (
                        <span className="rounded-ui border border-danger-border bg-danger-surface px-1.5 py-0.5 text-danger">
                          {t("admin.locked")}
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <td className="px-3 py-2">{w.plan}</td>
                  <td className="px-3 py-2">
                    <span className="block">{w.ownerName ?? t("admin.none")}</span>
                    <span className="block text-text-muted">{w.ownerEmail}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {num(w.members)}
                    {w.pendingInvites ? (
                      <span className="block text-text-muted">
                        {t("admin.invites", { count: num(w.pendingInvites) })}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {num(w.boards)}
                    {w.boardsInTrash ? (
                      <span className="block text-text-muted">
                        {t("admin.trash", { count: num(w.boardsInTrash) })}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {bytes(w.assetBytes)}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {t("admin.aiCredits", { count: num(w.aiCreditsThisMonth) })}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{date(w.lastActivity)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{date(w.createdAt)}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col items-start gap-2">
                      <form action={setLockedAction}>
                        {keep}
                        <input type="hidden" name="workspaceId" value={w.id} />
                        <input type="hidden" name="locked" value={w.lockedAt ? "off" : "on"} />
                        <button
                          type="submit"
                          className={ui.buttonSecondary}
                          aria-label={t(w.lockedAt ? "admin.unlockLabel" : "admin.lockLabel", {
                            name: w.name,
                          })}
                        >
                          {w.lockedAt ? t("admin.unlock") : t("admin.lock")}
                        </button>
                      </form>
                      <details>
                        <summary className={`cursor-pointer rounded-ui text-danger ${focus}`}>
                          {t("admin.delete")}
                        </summary>
                        <form
                          action={deleteWorkspaceAction}
                          className="mt-2 flex w-64 flex-col gap-2"
                        >
                          {keep}
                          <input type="hidden" name="workspaceId" value={w.id} />
                          <p className="text-text-muted">
                            {t("admin.deleteHint", { slug: w.slug })}
                          </p>
                          <input
                            name="confirm"
                            required
                            autoComplete="off"
                            spellCheck={false}
                            aria-label={t("admin.deleteConfirmLabel", { name: w.name })}
                            className={`font-mono ${ui.input}`}
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center justify-center rounded-ui border border-danger-border bg-danger-surface px-4 py-2 font-medium text-danger hover:opacity-90"
                            aria-label={t("admin.deleteFinalLabel", { name: w.name })}
                          >
                            {t("admin.deleteFinal")}
                          </button>
                        </form>
                      </details>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {pages > 1 ? (
          <nav aria-label={t("admin.pagination")} className="flex items-center gap-3 text-sm">
            {page > 1 ? (
              <Link
                href={pageHref(page - 1)}
                className={`rounded-ui text-brand underline ${focus}`}
              >
                {t("admin.prev")}
              </Link>
            ) : null}
            <span className="text-text-muted">{t("admin.pageOf", { page, pages })}</span>
            {page < pages ? (
              <Link
                href={pageHref(page + 1)}
                className={`rounded-ui text-brand underline ${focus}`}
              >
                {t("admin.next")}
              </Link>
            ) : null}
          </nav>
        ) : null}
        <LegalLinks />
      </div>
    </main>
  );
}
