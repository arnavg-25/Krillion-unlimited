import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// Let phones on the same Wi-Fi load dev assets/HMR from this machine's LAN IP.
const lanHosts = Object.values(networkInterfaces())
  .flat()
  .filter((n) => n && n.family === "IPv4" && !n.internal)
  .map((n) => n!.address);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: lanHosts,
  // The practice bank (no Supabase keys) reads seed files at runtime.
  outputFileTracingIncludes: {
    "/api/**": ["./seed/packs/*.json"],
  },
  // The Endless mode was called Unlimited before the game took that name.
  async redirects() {
    return [{ source: "/unlimited", destination: "/endless", permanent: true }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
