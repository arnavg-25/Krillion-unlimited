import type { Metadata } from "next";
import { RoomEntry } from "@/components/rooms/RoomEntry";
import { roomsAvailable } from "@/lib/rooms/server";
import { PACKS } from "@/lib/seed/schema";

export const metadata: Metadata = {
  title: "Versus · Fathom",
};

const packs = Object.entries(PACKS).map(([slug, name]) => ({ slug, name }));

export default function VersusPage() {
  return <RoomEntry mode="versus" packs={packs} roomsOn={roomsAvailable()} />;
}
