import type { Metadata } from "next";
import { EndlessGame } from "@/components/game/EndlessGame";
import { PACKS } from "@/lib/seed/schema";

export const metadata: Metadata = {
  title: "Endless · Fathom",
};

const packs = Object.entries(PACKS).map(([slug, name]) => ({ slug, name }));

export default function EndlessPage() {
  return <EndlessGame packs={packs} />;
}
