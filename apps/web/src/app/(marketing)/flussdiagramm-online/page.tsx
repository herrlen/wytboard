import type { Metadata } from "next";
import { MermaidMini } from "@/components/marketing/minis";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";
import { t, type MessageKey } from "@/i18n";
import "@/styles/marketing.css";

export const metadata: Metadata = landingMetadata("flowchart", "/flussdiagramm-online");
const m = (k: string) => t(`marketing.home.minis.${k}` as MessageKey);

export default function Page() {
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
