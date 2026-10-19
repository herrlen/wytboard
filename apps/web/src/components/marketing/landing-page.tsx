import type { ReactNode } from "react";
import { findTemplate, templateMeta } from "@wytboard/templates";
import type { MessageKey, Translate } from "@/i18n";
import { getLocale, getT } from "@/i18n/server";
import { socialMetadata } from "@/lib/seo";
import { templateText } from "@/lib/template-text";
import { appUrl } from "@/lib/urls";
import { TemplateCard } from "./template-card";

export type LandingKey = "whiteboard" | "mindmap" | "kanban" | "flowchart" | "miro";
const KEYS = ["a", "b", "c"] as const;

const texts = (t: Translate) => (page: LandingKey, key: string) =>
  t(`marketing.landing.${page}.${key}` as MessageKey);

/** Metadaten einer Landingpage aus den Texten. */
export async function landingMetadata(page: LandingKey, path: string) {
  const t = await getT();
  const l = texts(t);
  const title = `${l(page, "metaTitle")} | wytboard`;
  const description = l(page, "metaDescription");
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    ...socialMetadata({
      title,
      description,
      path,
      locale: await getLocale(),
      imageAlt: t("meta.title"),
    }),
  };
}

/** FAQ einer Landingpage als strukturierte Daten (schema.org FAQPage). */
function faqJsonLd(l: ReturnType<typeof texts>, page: LandingKey) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: KEYS.map((k) => ({
      "@type": "Question",
      name: l(page, `faq.${k}.q`),
      acceptedAnswer: { "@type": "Answer", text: l(page, `faq.${k}.a`) },
    })),
  };
}

/** Gemeinsamer Aufbau der SEO-Landingpages: Hero, drei Nutzenpunkte, Vorlagen, FAQ, CTA. */
export async function LandingPage({
  page,
  mini,
  templates,
}: {
  page: LandingKey;
  mini: ReactNode;
  templates: readonly string[];
}) {
  const t = await getT();
  const l = texts(t);
  const tt = templateText(await getLocale());
  const tpls = templates.flatMap((slug) => {
    const tpl = findTemplate(slug);
    return tpl ? [tt(templateMeta(tpl))] : [];
  });
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(l, page)) }}
      />
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:pt-16 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            {l(page, "title")}
          </h1>
          <p className="text-lg text-text-muted">{l(page, "lead")}</p>
          <a
            href={appUrl("/registrieren")}
            data-cta="landing"
            className="self-start rounded-ui bg-brand px-5 py-2.5 font-medium text-brand-contrast hover:bg-brand-hover"
          >
            {t("marketing.cta.start")}
          </a>
        </div>
        {mini}
      </section>

      <section className="bg-surface-muted">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="mb-8 text-3xl font-semibold tracking-tight">
            {t("marketing.landingCommon.why")}
          </h2>
          <ul className="grid gap-5 md:grid-cols-3">
            {KEYS.map((k) => (
              <li
                key={k}
                className="flex flex-col gap-2 rounded-ui border border-border bg-surface p-5"
              >
                <h3 className="text-lg font-semibold">{l(page, `points.${k}.title`)}</h3>
                <p className="text-text-muted">{l(page, `points.${k}.text`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {tpls.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="mb-8 text-3xl font-semibold tracking-tight">
            {t("marketing.landingCommon.templates")}
          </h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tpls.map((tpl) => (
              <li key={tpl.slug}>
                <TemplateCard template={tpl} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 pb-16">
        <h2 className="mb-8 text-3xl font-semibold tracking-tight">
          {t("marketing.landingCommon.faq")}
        </h2>
        <div className="flex max-w-3xl flex-col divide-y divide-border rounded-ui border border-border">
          {KEYS.map((k) => (
            <details key={k} className="group px-5 py-4">
              <summary className="cursor-pointer list-none font-medium">
                <span className="flex items-center justify-between gap-4">
                  {l(page, `faq.${k}.q`)}
                  <span
                    aria-hidden="true"
                    className="text-text-muted transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-3 text-text-muted">{l(page, `faq.${k}.a`)}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
