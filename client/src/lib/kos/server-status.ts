/** Constants, types, and pure helpers for backend server health status. */
import {
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  isKosProviderId,
  type KosProviderDescriptor,
  type KosProviderId,
  type KosProviderRuntime,
  type KosProvidersInfo,
} from "@kost-finder/shared";

export const SERVER_STATUS = {
  CHECKING: "checking",
  WAKING: "waking",
  ONLINE: "online",
  OFFLINE: "offline",
} as const;

export type ServerStatus = (typeof SERVER_STATUS)[keyof typeof SERVER_STATUS];

export interface ServerHealthInfo {
  status: string;
  service?: string;
  activeJobs?: number;
  queuedJobs?: number;
  latencyMs?: number;
  providers?: KosProvidersInfo;
}

const WAKEABLE_HTTP_STATUSES = new Set<number>([502, 503, 504]);

/** Returns true for HTTP status codes indicating a container cold start. */
export function isWakeableHttpStatus(statusCode: number): boolean {
  return WAKEABLE_HTTP_STATUSES.has(statusCode);
}

function parseProviderRuntime(value: unknown): KosProviderRuntime | undefined {
  if (
    value === KOS_PROVIDER_RUNTIME.NEXTJS ||
    value === KOS_PROVIDER_RUNTIME.SERVER
  ) {
    return value;
  }
  return undefined;
}

function parseProviderDescriptor(
  id: KosProviderId,
  raw: unknown,
): KosProviderDescriptor {
  if (!raw || typeof raw !== "object") {
    return { id, available: id === KOS_PROVIDER.SCRAPER };
  }
  const record = raw as Record<string, unknown>;
  const available =
    typeof record.available === "boolean"
      ? record.available
      : id === KOS_PROVIDER.SCRAPER;
  const runtime = parseProviderRuntime(record.runtime);
  const reason = typeof record.reason === "string" ? record.reason : undefined;
  return {
    id,
    available,
    ...(runtime ? { runtime } : {}),
    ...(reason ? { reason } : {}),
  };
}

function parseProvidersInfo(raw: unknown): KosProvidersInfo | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const record = raw as Record<string, unknown>;
  const providersMap =
    record.providers && typeof record.providers === "object"
      ? (record.providers as Record<string, unknown>)
      : {};
  const gmapsApi = parseProviderDescriptor(
    KOS_PROVIDER.GMAPS_API,
    providersMap[KOS_PROVIDER.GMAPS_API],
  );
  const scraper = parseProviderDescriptor(
    KOS_PROVIDER.SCRAPER,
    providersMap[KOS_PROVIDER.SCRAPER],
  );
  const defaultProvider = isKosProviderId(record.defaultProvider)
    ? record.defaultProvider
    : gmapsApi.available
      ? KOS_PROVIDER.GMAPS_API
      : KOS_PROVIDER.SCRAPER;

  return {
    defaultProvider,
    providers: {
      [KOS_PROVIDER.GMAPS_API]: gmapsApi,
      [KOS_PROVIDER.SCRAPER]: scraper,
    },
  };
}

/** Validate and parse a `GET /health` response payload. */
export function parseHealthPayload(
  statusCode: number,
  body: unknown,
  latencyMs: number,
): ServerHealthInfo | null {
  if (statusCode < 200 || statusCode >= 300 || !body || typeof body !== "object") {
    return null;
  }
  const record = body as Record<string, unknown>;
  if (record.status !== "ok") {
    return null;
  }
  return {
    status: "ok",
    service: typeof record.service === "string" ? record.service : undefined,
    activeJobs:
      typeof record.activeJobs === "number" ? record.activeJobs : undefined,
    queuedJobs:
      typeof record.queuedJobs === "number" ? record.queuedJobs : undefined,
    latencyMs,
    providers: parseProvidersInfo(record.providers),
  };
}
