import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    restoreMocks: true,
    clearMocks: true,
    mockReset: true,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: [
      "shared/src/**/*.test.ts",
      "server/src/**/*.test.ts",
      "client/src/**/*.test.ts",
      "tools/kos-finder/**/*.test.mjs",
    ],
    exclude: ["**/node_modules/**", "**/dist/**", "**/.next/**"],
  },
  resolve: {
    alias: {
      "@kost-finder/shared": path.resolve(__dirname, "shared/src/index.ts"),
      "@": path.resolve(__dirname, "client/src"),
    },
  },
});
