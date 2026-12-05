"use client";

import { useSyncExternalStore } from "react";
import { muteStore, setMuted } from "@/lib/sound";
import { SpeakerOff, SpeakerOn } from "./icons";

export function MuteToggle() {
  const muted = useSyncExternalStore(muteStore.subscribe, muteStore.get, muteStore.getServer);
  return (
    <button
      type="button"
      className="inline-flex size-11 items-center justify-center text-foam hover:text-paper"
      aria-pressed={muted}
      aria-label="Mute sound"
      onClick={() => setMuted(!muted)}
    >
      {muted ? <SpeakerOff size={18} /> : <SpeakerOn size={18} />}
    </button>
  );
}
