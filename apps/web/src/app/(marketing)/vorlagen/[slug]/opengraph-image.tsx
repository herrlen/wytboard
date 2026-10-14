import { ImageResponse } from "next/og";
import { findTemplate, TEMPLATES } from "@wytboard/templates";
import { OG_SIZE, OgCard } from "@/components/marketing/og-card";
import { t } from "@/i18n";

// Beim Build je Vorlage erzeugt (Farben aus den Tokens, siehe ../../opengraph-image.tsx)
export const dynamic = "force-static";
export const dynamicParams = false;
export const alt = t("marketing.og.templateAlt");
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return TEMPLATES.map((tpl) => ({ slug: tpl.slug }));
}

export default async function TemplateOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const tpl = findTemplate((await params).slug);
  return new ImageResponse(
    <OgCard
      eyebrow={t("marketing.og.templateEyebrow")}
      title={tpl?.name ?? t("meta.title")}
      footer={t("marketing.og.templateFooter")}
    />,
    size,
  );
}
