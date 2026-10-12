import Link from "next/link";
import type { ReactNode } from "react";
import { t } from "@/i18n";
import { LegalLinks } from "@/components/legal-links";

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-10 px-6 py-12">
      <Link href="/" className="text-lg font-semibold">
        wytboard
      </Link>
      <main className="flex flex-col gap-6">{children}</main>
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
        <Link href="/" className="text-sm text-text-muted hover:text-text hover:underline">
          {t("legal.nav.home")}
        </Link>
        <LegalLinks />
      </footer>
    </div>
  );
}
