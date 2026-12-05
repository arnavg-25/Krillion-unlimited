"use client";

import type { Howl as HowlType } from "howler";
import type { TierKey } from "@/lib/tiers";
import { localStore } from "@/lib/local-store";
import { renderWav, VOICES, type SoundName } from "@/lib/synth";

/**
 * Game sounds via Howler. Generated on first use; mute is remembered in
 * localStorage. Safe to call before any user gesture (Howler unlocks audio
 * on the first tap).
 */
export const muteStore = localStore<boolean>("fathom:muted", false);
const howls = new Map<SoundName, HowlType>();
let howler: typeof import("howler") | undefined;
let loading: Promise<void> | undefined;

function load(): Promise<void> {
  loading ??= import("howler").then((mod) => {
    howler = mod;
    mod.Howler.mute(isMuted());
  });
  return loading;
}

export function isMuted(): boolean {
  if (typeof window === "undefined") return false;
  return muteStore.get();
}

export function setMuted(muted: boolean): void {
  muteStore.set(muted);
  howler?.Howler.mute(muted);
}

export async function play(name: SoundName): Promise<void> {
  if (typeof window === "undefined" || isMuted()) return;
  await load();
  if (!howler) return;
  let h = howls.get(name);
  if (!h) {
    const [dur, voice] = VOICES[name];
    h = new howler.Howl({
      src: [renderWav(dur, voice)],
      format: ["wav"],
      volume: 0.7,
    });
    howls.set(name, h);
  }
  h.play();
}

export function preloadSounds(): void {
  void load();
}

export const TIER_SOUND: Record<TierKey, SoundName> = {
  plankton: "plop",
  red_herring: "herring",
  shoal: "bubble",
  rare_catch: "ping",
  deep_cut: "deep",
  leviathan: "whale",
};
