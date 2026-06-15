import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/scan": ["scanners/**/*"],
    "/api/simulate": ["scanners/**/*"],
  },
};

export default nextConfig;
