import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { TEMPLATES } from "@wytboard/templates";
import { HeroBoard } from "@/components/marketing/board-mock";
import {
  AiMini,
  CommentsMini,
  ExportMini,
  KanbanMini,
  LiveMini,
  MermaidMini,
  MindmapMini,
  TemplatePickMini,
  WorkshopMini,
} from "@/components/marketing/minis";
import { UseCaseTabs } from "@/components/marketing/use-case-tabs";
import type { MessageKey, Translate } from "@/i18n";
import { getLocale, getT } from "@/i18n/server";
import { templateText } from "@/lib/template-text";
import { env } from "@/lib/env";
import { OPERATOR } from "@/lib/operator";
import { appUrl } from "@/lib/urls";
import "@/styles/marketing.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const KEYS = ["a", "b", "c", "d", "e"] as const;

function Section({
  id,
  title,
  children,
  muted = false,
}: {
  id?: string;
  title: string;
  children: ReactNode;
  muted?: boolean;
}) {
  return (
    <section id={id} className={`scroll-mt-16 ${muted ? "bg-surface-muted" : ""}`}>
      <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
        <h2 className="mb-10 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function Points({ h, base, count }: { h: (key: string) => string; base: string; count: number }) {
  return (
    <ul className="flex flex-col gap-2">
      {KEYS.slice(0, count).map((k) => (
        <li key={k} className="flex gap-2">
          <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" />
          {h(`${base}.${k}`)}
        </li>
      ))}
    </ul>
  );
}

export default async function MarketingHome() {
  const t: Translate = await getT();
  const tt = templateText(await getLocale());
  const h = (key: string) => t(`marketing.home.${key}` as MessageKey);
  const m = (k: string) => h(`minis.${k}`);
  const names: [string, string] = [h("demo.cursor1"), h("demo.cursor2")];

  const steps = [
    { n: "01", key: "one", mini: <TemplatePickMini /> },
    { n: "02", key: "two", mini: <LiveMini names={names} texts={[m("live1"), m("live2")]} /> },
    { n: "03", key: "three", mini: <ExportMini label={m("export")} /> },
  ];

  const minis = {
    brainstorming: <AiMini prompt={m("aiPrompt")} items={[m("ai1"), m("ai2"), m("ai3")]} />,
    planning: (
      <KanbanMini columns={[m("kanban1"), m("kanban2"), m("kanban3")]} card={m("kanbanCard")} />
    ),
    diagrams: (
      <MermaidMini code={[m("code1"), m("code2"), m("code3")]} boxes={[m("box1"), m("box2")]} />
    ),
    workshops: <WorkshopMini time={m("time")} ideas={[m("idea1"), m("idea2")]} />,
  };

  const features = [
    {
      key: "mindmap",
      mini: <MindmapMini root={m("mindRoot")} branches={[m("mind1"), m("mind2"), m("mind3")]} />,
    },
    { key: "kanban", mini: minis.planning },
    { key: "mermaid", mini: minis.diagrams },
    { key: "workshop", mini: minis.workshops },
    {
      key: "comments",
      mini: <CommentsMini comment={m("comment")} versions={[m("version1"), m("version2")]} />,
    },
    { key: "ai", mini: minis.brainstorming },
  ];

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "wytboard",
      url: env.MARKETING_URL,
      email: OPERATOR.email,
      parentOrganization: { "@type": "Organization", name: OPERATOR.name },
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "wytboard",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description: t("meta.description"),
      offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:pt-16 lg:grid-cols-[5fr_6fr]">
        <div className="flex flex-col gap-6">
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            {h("title")}
          </h1>
          <p className="text-lg text-text-muted">{h("lead")}</p>
          <div className="flex flex-wrap gap-3">
            <a
              href={appUrl("/registrieren")}
              data-cta="hero"
              className="rounded-ui bg-brand px-5 py-2.5 font-medium text-brand-contrast hover:bg-brand-hover"
            >
              {t("marketing.cta.start")}
            </a>
            <Link
              href="/vorlagen"
              className="rounded-ui border border-border bg-surface-raised px-5 py-2.5 font-medium hover:bg-surface-muted"
            >
              {t("marketing.cta.templates")}
            </Link>
          </div>
          <ul className="flex flex-wrap gap-2 text-sm">
            {(["hosted", "live", "templates", "ai"] as const).map((c) => (
              <li key={c} className="rounded-full border border-border bg-surface-raised px-3 py-1">
                {h(`chips.${c}`)}
              </li>
            ))}
          </ul>
        </div>
        <figure className="flex flex-col gap-2">
          <HeroBoard />
          <figcaption className="sr-only">{h("demo.description")}</figcaption>
        </figure>
      </section>

      <Section title={h("steps.title")} muted>
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((s) => (
            <li
              key={s.key}
              className="flex flex-col gap-4 rounded-ui border border-border bg-surface p-5"
            >
              {s.mini}
              <p className="text-sm font-semibold text-brand">{s.n}</p>
              <h3 className="-mt-3 text-lg font-semibold">{h(`steps.${s.key}.title`)}</h3>
              <p className="text-text-muted">{h(`steps.${s.key}.text`)}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="einsatz" title={h("useCases.title")}>
        <UseCaseTabs
          label={h("useCases.label")}
          tabs={(["brainstorming", "planning", "diagrams", "workshops"] as const).map((id) => ({
            id,
            label: h(`useCases.${id}.name`),
            content: (
              <div className="grid items-center gap-8 md:grid-cols-2">
                <Points h={h} base={`useCases.${id}.points`} count={3} />
                {minis[id]}
              </div>
            ),
          }))}
        />
      </Section>

      <Section id="funktionen" title={h("features.title")} muted>
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <li
              key={f.key}
              className="flex flex-col gap-3 rounded-ui border border-border bg-surface p-5"
            >
              {f.mini}
              <h3 className="text-lg font-semibold">{h(`features.${f.key}.title`)}</h3>
              <p className="text-text-muted">{h(`features.${f.key}.text`)}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={h("trust.title")}>
        <div className="grid gap-8 md:grid-cols-[2fr_3fr]">
          <div className="flex items-center gap-3 self-start rounded-ui border border-border bg-surface-raised p-5">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-10 shrink-0 text-brand">
              <path
                d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="10" r="2.5" fill="currentColor" />
            </svg>
            <p className="font-medium">{t("marketing.hosted")}</p>
          </div>
          <Points h={h} base="trust.points" count={4} />
        </div>
      </Section>

      <Section title={h("templates.title")} muted>
        <p className="-mt-6 mb-8 max-w-2xl text-text-muted">{h("templates.text")}</p>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {TEMPLATES.slice(0, 6).map((tpl) => (
            <li key={tpl.slug}>
              <Link
                href={`/vorlagen/${tpl.slug}`}
                className="flex h-full flex-col gap-1 rounded-ui border border-border bg-surface p-4 hover:border-brand"
              >
                <span className="font-semibold">{tt(tpl).name}</span>
                <span className="text-sm text-text-muted">{tt(tpl).description}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/vorlagen" className="mt-6 inline-block font-medium text-brand underline">
          {h("templates.all")}
        </Link>
      </Section>

      <Section title={h("faq.title")}>
        <div className="flex max-w-3xl flex-col divide-y divide-border rounded-ui border border-border">
          {KEYS.map((k) => (
            <details key={k} className="group px-5 py-4">
              <summary className="cursor-pointer list-none font-medium marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {h(`faq.items.${k}.q`)}
                  <span
                    aria-hidden="true"
                    className="text-text-muted transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-3 text-text-muted">{h(`faq.items.${k}.a`)}</p>
            </details>
          ))}
        </div>
      </Section>

      <section className="bg-brand text-brand-contrast">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-16 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">{h("cta.title")}</h2>
            <p className="mt-2 opacity-90">{h("cta.text")}</p>
          </div>
          <a
            href={appUrl("/registrieren")}
            data-cta="bottom"
            className="rounded-ui bg-surface px-5 py-2.5 font-medium text-text hover:bg-surface-muted"
          >
            {t("marketing.cta.start")}
          </a>
        </div>
      </section>
    </>
  );
}
