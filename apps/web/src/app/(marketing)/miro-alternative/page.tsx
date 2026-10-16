import type { Metadata } from "next";
import { HeroBoard } from "@/components/marketing/board-mock";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";

import "@/styles/marketing.css";

export function generateMetadata(): Promise<Metadata> {
  return landingMetadata("miro", "/miro-alternative");
}

export default function Page() {
  return (
    <LandingPage page="miro" mini={<HeroBoard />} templates={["retro", "kanban", "mindmap"]} />
  );
}
