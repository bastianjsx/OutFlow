import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_URL;
if (!backendUrl) throw new Error("BACKEND_URL is missing. See .env.example.");

const nextConfig: NextConfig = {
  // The browser only sees the website. Google's "Connect Gmail" cookie needs that: it is not sent
  // between two different sites.
  rewrites() {
    return [{ source: "/api/:path*", destination: `${new URL(backendUrl).origin}/api/:path*` }];
  },
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Google sign-in needs to see the address of this page, also on http://localhost.
          { key: "Referrer-Policy", value: "no-referrer-when-downgrade" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
