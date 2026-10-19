import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findTemplate, TEMPLATES, templateMeta } from "@wytboard/templates";
import { TemplateCard } from "@/components/marketing/template-card";
import { getLocale, getT } from "@/i18n/server";
import { socialMetadata } from "@/lib/seo";
import { templateText } from "@/lib/template-text";
import { templateSvg } from "@/lib/template-svg";
import { appUrl } from "@/lib/urls";
import "@/styles/marketing.css";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = findTemplate((await params).slug);
  if (!found) return {};
  const t = await getT();
  const locale = await getLocale();
  const tpl = templateText(locale)(templateMeta(found));
  const title = t("marketing.templates.pageTitle", { name: tpl.name });
  return {
    title,
    description: tpl.description,
    alternates: { canonical: `/vorlagen/${tpl.slug}` },
    ...socialMetadata({
      title: `${title} | wytboard`,
      description: tpl.description,
      path: `/vorlagen/${tpl.slug}`,
      locale,
      imageAlt: t("meta.title"),
    }),
  };
}

export default async function TemplatePage({ params }: Params) {
  const found = findTemplate((await params).slug);
  if (!found) notFound();
  const t = await getT();
  const tt = templateText(await getLocale());
  const tpl = { ...tt(templateMeta(found)), build: found.build };
  const svg = templateSvg(tpl.slug);
  // Inhalt der Vorlage als Text (Frames und Überschriften) – lesbar für Menschen und Suchmaschinen
  const parts = [
    ...new Set(
      tpl
        .build()
        .flatMap((s) => (s.type === "frame" && s.name ? [s.name] : []))
        .filter(Boolean),
    ),
  ];
  const related = TEMPLATES.filter((o) => o.category === tpl.category && o.slug !== tpl.slug).slice(
    0,
    3,
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <Link href="/vorlagen" className="text-sm text-text-muted hover:text-text">
        ← {t("marketing.templates.back")}
      </Link>
      <div className="mt-6 grid items-start gap-10 lg:grid-cols-[2fr_3fr]">
        <div className="flex flex-col gap-5">
          <p className="text-sm font-medium text-brand">
            {t(`templates.categories.${tpl.category}`)}
          </p>
          <h1 className="text-4xl font-semibold tracking-tight">
            {t("marketing.templates.pageTitle", { name: tpl.name })}
          </h1>
          <p className="text-lg text-text-muted">{tpl.description}</p>
          <a
            href={appUrl(`/neu?vorlage=${tpl.slug}`)}
            data-cta="vorlage"
            className="self-start rounded-ui bg-brand px-5 py-2.5 font-medium text-brand-contrast hover:bg-brand-hover"
          >
            {t("marketing.templates.use")}
          </a>
          {parts.length > 0 && (
            <div>
              <h2 className="mb-2 font-semibold">{t("marketing.templates.contains")}</h2>
              <ul className="flex flex-wrap gap-2 text-sm">
                {parts.map((p) => (
                  <li key={p} className="rounded-full border border-border px-3 py-1">
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h2 className="mb-2 font-semibold">{t("marketing.templates.how")}</h2>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-text-muted">
              {(["a", "b", "c"] as const).map((k) => (
                <li key={k}>{t(`marketing.templates.howSteps.${k}`)}</li>
              ))}
            </ol>
          </div>
        </div>
        <figure className="overflow-hidden rounded-[14px] border border-border shadow-soft">
          <div
            role="img"
            aria-label={t("marketing.templates.previewLabel", { name: tpl.name })}
            className="wb-mock aspect-[16/10] p-4 [&_svg]:size-full"
            dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
          />
        </figure>
      </div>
      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-5 text-2xl font-semibold">{t("marketing.templates.related")}</h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((o) => (
              <li key={o.slug}>
                <TemplateCard template={tt(templateMeta(o))} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
