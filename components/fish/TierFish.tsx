import { TIERS, type TierKey } from "@/lib/tiers";
import { PixelSprite } from "./PixelSprite";

/** The tier's fish, named for screen readers (tier is never colour alone). */
export function TierFish({ tier, size = 48, className }: { tier: TierKey | null; size?: number; className?: string }) {
  return (
    <PixelSprite
      name={tier ?? "boot"}
      size={size}
      title={tier ? TIERS[tier].name : "Not on the chart"}
      className={className}
    />
  );
}
