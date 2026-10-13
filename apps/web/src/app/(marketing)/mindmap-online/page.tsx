import type { Metadata } from "next";
import { MindmapMini } from "@/components/marketing/minis";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";
import { t, type MessageKey } from "@/i18n";
import "@/styles/marketing.css";

export const metadata: Metadata = landingMetadata("mindmap", "/mindmap-online");
const m = (k: string) => t(`marketing.home.minis.${k}` as MessageKey);

export default function Page() {
  return (
    <LandingPage
      page="mindmap"
      mini={<MindmapMini root={m("mindRoot")} branches={[m("mind1"), m("mind2"), m("mind3")]} />}
      templates={["mindmap", "brainstorming", "persona"]}
    />
  );
}
