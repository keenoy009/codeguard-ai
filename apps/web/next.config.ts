import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // Docker images set NEXT_STANDALONE=1 to get a small self-contained server (.next/standalone).
  // Off by default: local `next build`/`next start` keep working, and Windows needs no symlink rights.
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/backend/:path*",
        destination: `${API_URL}/:path*`,
      },
      // Lets one public address (this web app) serve GitHub's webhooks too, so a single-domain
      // deployment only needs PUBLIC_API_URL to point at the web app's URL.
      {
        source: "/api/webhooks/github",
        destination: `${API_URL}/api/webhooks/github`,
      },
    ];
  },
};

export default nextConfig;