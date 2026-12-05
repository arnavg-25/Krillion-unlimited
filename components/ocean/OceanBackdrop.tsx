"use client";

import { useEffect } from "react";
import { PixelSprite } from "@/components/fish/PixelSprite";

/**
 * The sea behind every screen: depth tint, caustic light near the surface,
 * rising pixel bubbles and the odd silhouette drifting past. Pure CSS
 * animation (compositor-only), frozen under prefers-reduced-motion.
 *
 * `depth` runs 0 (surface) → 1 (the black). It drives --depth on <html>,
 * which the body background and caustics read.
 */
const BUBBLES = [
  { left: "8%", size: 6, dur: 14, delay: -2 },
  { left: "17%", size: 4, dur: 11, delay: -7 },
  { left: "29%", size: 8, dur: 18, delay: -11 },
  { left: "71%", size: 4, dur: 12, delay: -4 },
  { left: "83%", size: 6, dur: 16, delay: -9 },
  { left: "92%", size: 4, dur: 10, delay: -1 },
  { left: "62%", size: 6, dur: 20, delay: -15 },
];

export function OceanBackdrop({ depth }: { depth: number }) {
  useEffect(() => {
    const d = Math.max(0, Math.min(1, depth));
    document.documentElement.style.setProperty("--depth", d.toFixed(3));
  }, [depth]);

  return (
    <div className="ocean" aria-hidden>
      <div className="caustics" />
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          className="bubble"
          style={{ left: b.left, width: b.size, height: b.size, animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s` }}
        />
      ))}
      <div className="drifter drifter-a">
        <PixelSprite name="red_herring" size={64} flip />
      </div>
      <div className="drifter drifter-b">
        <PixelSprite name="shoal" size={72} />
      </div>
    </div>
  );
}
