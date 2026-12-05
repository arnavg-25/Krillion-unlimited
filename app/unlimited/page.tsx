import type { Metadata } from "next";
import { UnlimitedGame } from "@/components/game/UnlimitedGame";
import { PACKS } from "@/lib/seed/schema";

export const metadata: Metadata = {
  title: "Unlimited · Fathom",
};

const packs = Object.entries(PACKS).map(([slug, name]) => ({ slug, name }));

export default function UnlimitedPage() {
  return <UnlimitedGame packs={packs} />;
}
