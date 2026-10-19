import type { Metadata } from "next";
import { TEMPLATE_CATEGORIES, TEMPLATES, templateMeta } from "@wytboard/templates";
import { TemplateCard } from "@/components/marketing/template-card";
import { getLocale, getT } from "@/i18n/server";
import { socialMetadata } from "@/lib/seo";
import { templateText } from "@/lib/template-text";
import "@/styles/marketing.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const description = t("marketing.templates.metaDescription");
  return {
    title: t("marketing.templates.title"),
    description,
    alternates: { canonical: "/vorlagen" },
    ...socialMetadata({
      title: `${t("marketing.templates.title")} | wytboard`,
      description,
      path: "/vorlagen",
      locale: await getLocale(),
      imageAlt: t("meta.title"),
    }),
  };
}

export default async function TemplatesPage() {
  const t = await getT();
  const tt = templateText(await getLocale());
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <h1 className="text-4xl font-semibold tracking-tight">{t("marketing.templates.title")}</h1>
      <p className="mt-4 max-w-2xl text-lg text-text-muted">{t("marketing.templates.lead")}</p>
      <nav aria-label={t("templates.title")} className="mt-8 flex flex-wrap gap-2 text-sm">
        {TEMPLATE_CATEGORIES.map((c) => (
          <a
            key={c}
            href={`#${c}`}
            className="rounded-full border border-border px-3 py-1 hover:bg-surface-muted"
          >
            {t(`templates.categories.${c}`)}
          </a>
        ))}
      </nav>
      {TEMPLATE_CATEGORIES.map((c) => (
        <section key={c} id={c} className="mt-12 scroll-mt-20">
          <h2 className="mb-5 text-2xl font-semibold">{t(`templates.categories.${c}`)}</h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.filter((tpl) => tpl.category === c).map((tpl) => (
              <li key={tpl.slug}>
                <TemplateCard template={tt(templateMeta(tpl))} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
