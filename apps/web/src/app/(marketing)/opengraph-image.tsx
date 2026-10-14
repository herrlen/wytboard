import { ImageResponse } from "next/og";
import { OG_SIZE, OgCard } from "@/components/marketing/og-card";
import { t } from "@/i18n";

// Beim Build erzeugt: Die Farben kommen aus src/styles/tokens.css, das im Container fehlt.
export const dynamic = "force-static";
export const alt = t("meta.title");
export const size = OG_SIZE;
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <OgCard
      eyebrow={t("marketing.og.eyebrow")}
      title={t("marketing.og.title")}
      footer={t("marketing.og.footer")}
    />,
    size,
  );
}
