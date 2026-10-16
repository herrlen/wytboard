import type { Metadata } from "next";
import { MindmapMini } from "@/components/marketing/minis";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";
import type { MessageKey } from "@/i18n";
import { getT } from "@/i18n/server";
import "@/styles/marketing.css";

export function generateMetadata(): Promise<Metadata> {
  return landingMetadata("mindmap", "/mindmap-online");
}

export default async function Page() {
  const t = await getT();
  const m = (k: string) => t(`marketing.home.minis.${k}` as MessageKey);
  return (
    <LandingPage
      page="mindmap"
      mini={<MindmapMini root={m("mindRoot")} branches={[m("mind1"), m("mind2"), m("mind3")]} />}
      templates={["mindmap", "brainstorming", "persona"]}
    />
  );
}
