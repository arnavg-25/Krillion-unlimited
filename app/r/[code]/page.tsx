import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RoomClient } from "@/components/rooms/RoomClient";
import { normalizeCode } from "@/lib/rooms/code";
import { PACKS } from "@/lib/seed/schema";

export const metadata: Metadata = {
  title: "Room · Fathom",
};

const packs = Object.entries(PACKS).map(([slug, name]) => ({ slug, name }));

async function Room({ params }: { params: PageProps<"/r/[code]">["params"] }) {
  const code = normalizeCode((await params).code);
  if (!code) notFound();
  return <RoomClient code={code} packs={packs} />;
}

/** A private room: /r/CODE is the link friends get. */
export default function RoomPage({ params }: PageProps<"/r/[code]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-sea" />}>
      <Room params={params} />
    </Suspense>
  );
}
