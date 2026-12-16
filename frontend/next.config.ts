import type { NextConfig } from "next";
import { browserRewrites } from "./src/lib/hosting.ts";

const nextConfig: NextConfig = {
  rewrites: async () => browserRewrites(process.env),
  // Trace a minimal runtime for Docker while keeping local next start and Playwright intact.
  output: process.env.JOBRADAR_STANDALONE === "true" ? "standalone" : undefined,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // This package owns its dependencies independently of the repository lockfile.
    root: __dirname,
    // Compile global Tailwind styles during development and production builds.
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
