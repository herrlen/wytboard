import type { Metadata } from "next";
import { KanbanMini } from "@/components/marketing/minis";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";
import type { MessageKey } from "@/i18n";
import { getT } from "@/i18n/server";
import "@/styles/marketing.css";

export function generateMetadata(): Promise<Metadata> {
  return landingMetadata("kanban", "/kanban-board-online");
}

export default async function Page() {
  const t = await getT();
  const m = (k: string) => t(`marketing.home.minis.${k}` as MessageKey);
  return (
    <LandingPage
      page="kanban"
      mini={
        <KanbanMini columns={[m("kanban1"), m("kanban2"), m("kanban3")]} card={m("kanbanCard")} />
      }
      templates={["kanban", "roadmap", "okr"]}
    />
  );
}
