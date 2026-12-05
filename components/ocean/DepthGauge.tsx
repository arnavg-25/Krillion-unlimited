"use client";

import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect } from "react";
import { PixelSprite } from "@/components/fish/PixelSprite";

/**
 * Sounding line down the left edge (SPEC.md §6): ticks every 500 m, labels
 * every 1,000 m, and a little sub that sinks on a spring when points land.
 * The scale grows in 2,000 m steps so the sub never runs off the bottom.
 */
export function DepthGauge({ depth }: { depth: number }) {
  const span = Math.max(2000, Math.ceil((depth + 500) / 2000) * 2000);
  const reduced = useReducedMotion();
  const spring = useSpring(depth / span, { stiffness: 90, damping: 14, mass: 1.1 });
  const top = useTransform(spring, (v) => `calc(${Math.min(1, v) * 100}% - 12px)`);

  useEffect(() => {
    if (reduced) spring.jump(depth / span);
    else spring.set(depth / span);
  }, [depth, span, spring, reduced]);

  const ticks = [];
  for (let m = 0; m <= span; m += 500) ticks.push(m);

  return (
    <div className="gauge" role="img" aria-label={`Depth ${depth.toLocaleString("en-US")} metres`}>
      <div className="gauge-line" />
      {ticks.map((m) => (
        <div key={m} className="gauge-tick" style={{ top: `${(m / span) * 100}%` }} data-major={m % 1000 === 0}>
          {m % 1000 === 0 && m > 0 ? <span className="font-pixel">{m / 1000}k</span> : null}
        </div>
      ))}
      <motion.div className="gauge-sub" style={{ top }}>
        <PixelSprite name="sub" size={28} />
      </motion.div>
    </div>
  );
}
