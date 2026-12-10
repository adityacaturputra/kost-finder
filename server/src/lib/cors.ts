import cors from "cors";

export const DEFAULT_FRONTEND_ORIGINS: readonly string[] = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

/** Typed error thrown when a request origin is rejected by CORS. */
export class CorsOriginError extends Error {
  readonly statusCode = 403;
  constructor(origin: string) {
    super(`CORS blocked for origin: ${origin}`);
    this.name = "CorsOriginError";
  }
}

/** Strip trailing slashes for consistent origin comparison. */
export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

/** Read allowed frontend origins from `FRONTEND_URL` and `FRONTEND_ORIGINS`. */
export function parseFrontendOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const configuredOrigins = [env.FRONTEND_URL, env.FRONTEND_ORIGINS]
    .flatMap((value) => String(value || "").split(","))
    .map(normalizeOrigin)
    .filter(Boolean);

  if (configuredOrigins.length > 0) {
    return Array.from(new Set(configuredOrigins));
  }

  return [...DEFAULT_FRONTEND_ORIGINS];
}

/** Check whether an origin matches any literal or wildcard (`*`) pattern. */
export function isOriginAllowed(
  origin: string,
  allowedPatterns: readonly string[],
): boolean {
  const normalized = normalizeOrigin(origin);
  for (const pattern of allowedPatterns) {
    const cleanPattern = normalizeOrigin(pattern);
    if (cleanPattern === "*" || cleanPattern === normalized) {
      return true;
    }
    if (cleanPattern.includes("*")) {
      const escaped = cleanPattern
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, "[^/]+");
      if (new RegExp(`^${escaped}$`).test(normalized)) {
        return true;
      }
    }
  }
  return false;
}

/** Standard CORS middleware for Kost Finder API and SSE endpoints. */
export function createCorsMiddleware(allowedOrigins: readonly string[]) {
  return cors({
    origin(origin, callback) {
      if (!origin || isOriginAllowed(origin, allowedOrigins)) {
        callback(null, true);
        return;
      }
      callback(new CorsOriginError(origin));
    },
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Last-Event-ID"],
    exposedHeaders: ["Content-Disposition"],
    credentials: true,
  });
}
