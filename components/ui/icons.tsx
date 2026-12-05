/** Hand-drawn pixel icons (8×8 grid, crisp edges). Decorative unless titled. */
function Pixels({
  d,
  size = 16,
  className,
}: {
  d: string;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 8 8"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={className}
      aria-hidden
      fill="currentColor"
    >
      <path d={d} />
    </svg>
  );
}

export const ArrowLeft = (p: { size?: number; className?: string }) => (
  <Pixels {...p} d="M3 1h1v1H3zM2 2h1v1H2zM1 3h6v2H1zM2 5h1v1H2zM3 6h1v1H3z" />
);

export const ArrowRight = (p: { size?: number; className?: string }) => (
  <Pixels {...p} d="M4 1h1v1H4zM5 2h1v1H5zM1 3h6v2H1zM5 5h1v1H5zM4 6h1v1H4z" />
);

export const SpeakerOn = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M0 3h2v2H0zM2 2h1v4H2zM3 1h1v6H3zM5 2h1v1H5zM6 3h1v2H6zM5 5h1v1H5z"
  />
);

export const SpeakerOff = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M0 3h2v2H0zM2 2h1v4H2zM3 1h1v6H3zM5 2h1v1H5zM7 2h1v1H7zM6 3h1v2H6zM5 5h1v1H5zM7 5h1v1H7z"
  />
);

export const Anchor = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M3 0h2v1H3zM3 1h1v1H3zM4 1h1v1H4zM2 2h4v1H2zM3 3h2v3H3zM0 4h1v2H0zM7 4h1v2H7zM1 6h2v1H1zM5 6h2v1H5zM3 6h2v2H3z"
  />
);

export const ShareUp = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M3 0h2v1H3zM2 1h4v1H2zM3 2h2v3H3zM0 3h2v1H0zM6 3h2v1H6zM0 4h1v3H0zM7 4h1v3H7zM0 7h8v1H0z"
  />
);

export const CopyBoxes = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M0 0h5v1H0zM0 1h1v4H0zM4 1h1v2H4zM1 4h2v1H1zM3 3h5v1H3zM3 4h1v3H3zM7 4h1v3H7zM3 7h5v1H3z"
  />
);

export const Tick = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M7 1h1v2H7zM6 3h1v1H6zM5 4h1v1H5zM4 5h1v1H4zM3 6h1v1H3zM2 5h1v1H2zM1 4h1v1H1zM0 3h1v1H0z"
  />
);

export const Pause = (p: { size?: number; className?: string }) => (
  <Pixels {...p} d="M1 1h2v6H1zM5 1h2v6H5z" />
);

export const Play = (p: { size?: number; className?: string }) => (
  <Pixels {...p} d="M2 1h1v6H2zM3 2h1v4H3zM4 3h1v2H4zM5 3h1v2H5z" />
);

export const Plus = (p: { size?: number; className?: string }) => (
  <Pixels {...p} d="M3 1h2v6H3zM1 3h6v2H1z" />
);

export const Cross = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M1 1h2v1H1zM2 2h2v1H2zM3 3h2v2H3zM2 5h2v1H2zM1 6h2v1H1zM5 1h2v1H5zM4 2h2v1H4zM4 5h2v1H4zM5 6h2v1H5z"
  />
);

export const Heart = (p: { size?: number; className?: string }) => (
  <Pixels
    {...p}
    d="M1 1h2v1H1zM5 1h2v1H5zM0 2h8v2H0zM1 4h6v1H1zM2 5h4v1H2zM3 6h2v1H3z"
  />
);

export const ChevronDown = (p: { size?: number; className?: string }) => (
  <Pixels {...p} d="M1 2h2v2H1zM5 2h2v2H5zM3 4h2v2H3z" />
);
