import type { Metadata } from "next";
import { MermaidMini } from "@/components/marketing/minis";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";
import type { MessageKey } from "@/i18n";
import { getT } from "@/i18n/server";
import "@/styles/marketing.css";

export function generateMetadata(): Promise<Metadata> {
  return landingMetadata("flowchart", "/flussdiagramm-online");
}

export default async function Page() {
  const t = await getT();
  const m = (k: string) => t(`marketing.home.minis.${k}` as MessageKey);
  return (
    <LandingPage
      page="flowchart"
      mini={
        <MermaidMini code={[m("code1"), m("code2"), m("code3")]} boxes={[m("box1"), m("box2")]} />
      }
      templates={["flowchart", "user-journey", "org-chart"]}
    />
  );
}
