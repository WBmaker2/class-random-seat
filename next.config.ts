import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,
  // Next.js 16.5 type-checks with the tsc CLI, which no longer skips test files.
  typescript: { tsconfigPath: "tsconfig.build.json" },
};

export default nextConfig;
