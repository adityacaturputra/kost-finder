import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Load `.env` from the monorepo root and `server/` without overriding existing env vars. */
export function loadServerEnvironment(): void {
  const serverDir = path.resolve(__dirname, "..", "..");
  const repoRootDir = path.resolve(serverDir, "..");
  const envCandidates = [
    path.join(repoRootDir, ".env"),
    path.join(serverDir, ".env"),
  ];

  for (const envFile of envCandidates) {
    if (fs.existsSync(envFile)) {
      dotenv.config({ path: envFile, override: false });
    }
  }
}

/** Parse an env integer clamped to `[min, max]` with a deterministic fallback. */
export function parseEnvInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

/** Returns true when an env flag is `"1"` or `"true"`. */
export function isEnvFlagEnabled(value: string | undefined): boolean {
  return value === "1" || value === "true";
}
