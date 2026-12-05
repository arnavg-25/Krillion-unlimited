import { PIXEL_COLORS, SPRITES, type SpriteName } from "./sprites";

interface Run {
  x: number;
  y: number;
  w: number;
  ch: string;
}

/** Merge horizontal runs of one colour so a sprite is ~40 rects, not 256. */
function runs(rows: readonly string[]): Run[] {
  const out: Run[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let w = 1;
      while (x + w < row.length && row[x + w] === ch) w++;
      if (ch !== ".") out.push({ x, y, w, ch });
      x += w;
    }
  });
  return out;
}

const CACHE = new Map<SpriteName, Run[]>();

export function PixelSprite({
  name,
  size = 48,
  title,
  className,
  flip = false,
}: {
  name: SpriteName;
  size?: number;
  /** Accessible name. Omit for decorative sprites. */
  title?: string;
  className?: string;
  flip?: boolean;
}) {
  let r = CACHE.get(name);
  if (!r) {
    r = runs(SPRITES[name]);
    CACHE.set(name, r);
  }
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      {r.map((run) => (
        <rect
          key={`${run.x}-${run.y}`}
          x={run.x}
          y={run.y}
          width={run.w}
          height={1}
          fill={PIXEL_COLORS[run.ch]}
          className={name === "deep_cut" && run.ch === "b" ? "lure" : undefined}
        />
      ))}
    </svg>
  );
}
