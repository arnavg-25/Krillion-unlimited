import type { Metadata } from "next";
import { PartyGame } from "@/components/game/PartyGame";
import { PACKS } from "@/lib/seed/schema";

export const metadata: Metadata = {
  title: "Puffer Party · Fathom",
};

const packs = Object.entries(PACKS).map(([slug, name]) => ({ slug, name }));

export default function PartyPage() {
  return <PartyGame packs={packs} />;
}
