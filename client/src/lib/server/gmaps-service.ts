/**
 * Server-only singleton factory for the Next.js Route Handlers' Google Places API (New)
 * provider, wrapped with the shared `CachedGmapsPlacesService` decorator.
 */
import {
  CachedGmapsPlacesService,
  GmapsPlacesClient,
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  type GmapsPlacesService,
  type KosProviderDescriptor,
  type KosSseEvent,
} from "@kost-finder/shared";

const GMAPS_UNAVAILABLE_REASON =
  "GMAPS_API_KEY belum diisi di client/.env.local (atau env server).";

interface CachedServiceState {
  apiKey: string;
  service: GmapsPlacesService;
}

let cachedState: CachedServiceState | null = null;

/** Reset cached service singleton (used by automated tests). */
export function resetNextGmapsService(): void {
  cachedState = null;
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

/** Return runtime availability metadata for the Next.js Google Maps API handler (never exposes secrets). */
export function getNextGmapsAvailability(
  env: NodeJS.ProcessEnv = process.env,
): KosProviderDescriptor {
  const apiKey = (env.GMAPS_API_KEY ?? "").trim();
  if (!apiKey) {
    return {
      id: KOS_PROVIDER.GMAPS_API,
      available: false,
      runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
      reason: GMAPS_UNAVAILABLE_REASON,
    };
  }
  return {
    id: KOS_PROVIDER.GMAPS_API,
    available: true,
    runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
  };
}

/** Return the cached Google Places service for Next.js Route Handlers, or null when unconfigured. */
export function getNextGmapsService(
  env: NodeJS.ProcessEnv = process.env,
): GmapsPlacesService | null {
  const apiKey = (env.GMAPS_API_KEY ?? "").trim();
  if (!apiKey) return null;

  if (cachedState && cachedState.apiKey === apiKey) {
    return cachedState.service;
  }

  const maxPagesPerQuery = parseBoundedInt(env.GMAPS_MAX_PAGES_PER_QUERY, 2, 1, 3);
  const cacheTtlMs = parseBoundedInt(
    env.GMAPS_CACHE_TTL_MS,
    30 * 60 * 1000,
    0,
    24 * 60 * 60 * 1000,
  );

  const client = new GmapsPlacesClient({ apiKey, maxPagesPerQuery });
  const service: GmapsPlacesService =
    cacheTtlMs === 0
      ? client
      : new CachedGmapsPlacesService(client, {
          geocodeTtlMs: cacheTtlMs,
          detailTtlMs: cacheTtlMs,
          searchTtlMs: Math.min(cacheTtlMs, 10 * 60 * 1000),
        });

  cachedState = { apiKey, service };
  return service;
}

/** Format a typed `@kost-finder/shared` SSE event as a wire-protocol frame. */
export function formatSseFrame(seq: number, event: KosSseEvent): string {
  return `id: ${seq}\nevent: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

/** Extract a safe error message from unknown thrown values. */
export function toRouteErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
