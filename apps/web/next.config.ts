import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The workspace package is consumed as TypeScript source.
  transpilePackages: ["bengali-spell-checker"],
};

export default nextConfig;
