import type { Metadata } from "next";
import { KanbanMini } from "@/components/marketing/minis";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";
import { t, type MessageKey } from "@/i18n";
import "@/styles/marketing.css";

export const metadata: Metadata = landingMetadata("kanban", "/kanban-board-online");
const m = (k: string) => t(`marketing.home.minis.${k}` as MessageKey);

export default function Page() {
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
