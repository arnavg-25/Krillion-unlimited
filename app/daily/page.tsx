import type { Metadata } from "next";
import { DailyGame } from "@/components/game/DailyGame";

export const metadata: Metadata = {
  title: "Daily Dive · Fathom",
  description: "Seven prompts, the same for everyone today. Name the thing nobody else would.",
};

export default function DailyPage() {
  return <DailyGame />;
}
