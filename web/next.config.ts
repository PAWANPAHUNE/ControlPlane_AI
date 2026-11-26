import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The whole app is per-user and dynamic (auth + live backend), so the
  // scaffold's cacheComponents/partialPrefetching defaults are turned off: they
  // forbid `dynamic = "force-dynamic"` route handlers and add nothing here.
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
