import type { Metadata } from "next";
import { HeroBoard } from "@/components/marketing/board-mock";
import { LandingPage, landingMetadata } from "@/components/marketing/landing-page";

import "@/styles/marketing.css";

export const metadata: Metadata = landingMetadata("whiteboard", "/online-whiteboard");

export default function Page() {
  return (
    <LandingPage
      page="whiteboard"
      mini={<HeroBoard />}
      templates={["brainstorming", "retro", "workshop-agenda"]}
    />
  );
}
