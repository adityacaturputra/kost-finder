import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import type { NextConfig } from "next";

const clientDir = process.cwd();
const envCandidates = [
  path.resolve(clientDir, "../.env"),
  path.resolve(clientDir, ".env"),
];
for (const envFile of envCandidates) {
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile, override: false });
  }
}

const nextConfig: NextConfig = {
  transpilePackages: ["@kost-finder/shared"],
  turbopack: {
    root: path.resolve(clientDir, ".."),
  },
  async redirects() {
    return [
      { source: "/kos", destination: "/", permanent: true },
      { source: "/kos/demo", destination: "/demo", permanent: true },
    ];
  },
};

export default nextConfig;
