/** Constants, types, and pure helpers for backend server health status. */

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
}

const WAKEABLE_HTTP_STATUSES = new Set<number>([502, 503, 504]);

/** Returns true for HTTP status codes indicating a container cold start. */
export function isWakeableHttpStatus(statusCode: number): boolean {
  return WAKEABLE_HTTP_STATUSES.has(statusCode);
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
  };
}
