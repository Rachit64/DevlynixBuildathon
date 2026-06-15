import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/scan": [
      "scanners/*.py",
      "scanners/requirements.txt",
      "scanners/requests/**/*",
      "scanners/urllib3/**/*",
      "scanners/idna/**/*",
      "scanners/charset_normalizer/**/*",
      "scanners/certifi/**/*",
    ],
    "/api/simulate": [
      "scanners/*.py",
      "scanners/requirements.txt",
      "scanners/requests/**/*",
      "scanners/urllib3/**/*",
      "scanners/idna/**/*",
      "scanners/charset_normalizer/**/*",
      "scanners/certifi/**/*",
    ],
  },
};

export default nextConfig;
