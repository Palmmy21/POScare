import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: { optimizePackageImports: ["lucide-react", "recharts"], serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;
