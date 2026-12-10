import {
  KOS_API_PATHS,
  KOS_JOB_STATUS,
  KOS_PROVIDER_RUNTIME,
  NEXT_KOS_API_PATHS,
  type ExportFormat,
  type KosItem,
  type KosJob,
  type KosOrigin,
  type KosProviderId,
  type KosProviderRuntime,
  type KosReview,
} from "@kost-finder/shared";
import { buildBackendApiUrl } from "@/lib/backend-url";
import { SERVER_WAKE_MESSAGES } from "./constants";
import { downloadLocalKosExport } from "./export-local";
import { isWakeableHttpStatus } from "./server-status";

/** Error thrown when the backend server is cold-starting or unreachable. */
export class ServerWakingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ServerWakingError";
  }
}

async function postJson<T>(
  url: string,
  body: unknown,
  fallbackError: string,
  signal?: AbortSignal,
  treatUnreachableAsWaking = true,
): Promise<T> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (treatUnreachableAsWaking && isWakeableHttpStatus(response.status)) {
      throw new ServerWakingError(SERVER_WAKE_MESSAGES.COLD_START);
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      throw new Error(data?.error ?? fallbackError);
    }
    return data as T;
  } catch (err) {
    if (treatUnreachableAsWaking && err instanceof TypeError) {
      throw new ServerWakingError(SERVER_WAKE_MESSAGES.UNREACHABLE);
    }
    throw err;
  }
}

export async function geocodeOrigin(
  query: string,
  options?: { provider?: KosProviderId; runtime?: KosProviderRuntime },
  signal?: AbortSignal,
): Promise<KosOrigin> {
  const isNextRuntime = options?.runtime === KOS_PROVIDER_RUNTIME.NEXTJS;
  const endpoint = isNextRuntime
    ? NEXT_KOS_API_PATHS.GEOCODE
    : buildBackendApiUrl(KOS_API_PATHS.GEOCODE);
  const body = isNextRuntime
    ? { query }
    : options?.provider
      ? { query, provider: options.provider }
      : { query };

  const data = await postJson<{ origin: KosOrigin }>(
    endpoint,
    body,
    "Lokasi tidak ditemukan",
    signal,
    !isNextRuntime,
  );
  return data.origin;
}

export async function createKosJob(input: {
  origin: KosOrigin;
  maxDistance: number;
  queries: readonly string[];
  provider?: KosProviderId;
  wideSearch?: boolean;
}): Promise<KosJob> {
  const data = await postJson<{ id: string; job?: KosJob }>(
    buildBackendApiUrl(KOS_API_PATHS.JOBS),
    input,
    "Gagal membuat job",
  );
  return (
    data.job ?? {
      id: data.id,
      createdAt: Date.now(),
      status: KOS_JOB_STATUS.QUEUED,
      provider: input.provider,
      origin: input.origin,
      maxDistance: input.maxDistance,
      queries: [...input.queries],
      progress: { phase: KOS_JOB_STATUS.QUEUED, message: "Menunggu antrean" },
      items: [],
      log: [],
    }
  );
}

export async function fetchKosJob(
  jobId: string,
  signal?: AbortSignal,
): Promise<{ job: KosJob | null; error: string | null }> {
  const response = await fetch(buildBackendApiUrl(KOS_API_PATHS.job(jobId)), {
    cache: "no-store",
    signal,
  });
  const data = await response.json().catch(() => null);
  if (response.ok && data?.success && data.job) {
    return { job: data.job as KosJob, error: null };
  }
  return {
    job: null,
    error: data?.error ?? SERVER_WAKE_MESSAGES.STREAM_DISCONNECTED,
  };
}

export async function cancelKosJob(jobId: string): Promise<void> {
  const response = await fetch(buildBackendApiUrl(KOS_API_PATHS.job(jobId)), {
    method: "DELETE",
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? "Gagal membatalkan pencarian");
  }
}

export async function fetchKosReviews(
  target: {
    url: string;
    placeId?: string | null;
    provider?: KosProviderId;
    runtime?: KosProviderRuntime;
  },
  limit = 10,
  signal?: AbortSignal,
): Promise<KosReview[]> {
  const isNextRuntime = target.runtime === KOS_PROVIDER_RUNTIME.NEXTJS;
  const endpoint = isNextRuntime
    ? NEXT_KOS_API_PATHS.DETAIL
    : buildBackendApiUrl(KOS_API_PATHS.DETAIL);

  const data = await postJson<{ reviews?: { reviews?: KosReview[] } }>(
    endpoint,
    {
      url: target.url,
      placeId: target.placeId ?? undefined,
      provider: target.provider,
      limit,
    },
    "Gagal memuat ulasan",
    signal,
    !isNextRuntime,
  );
  return data.reviews?.reviews ?? [];
}

export async function downloadKosExport(input: {
  items: readonly KosItem[];
  origin: KosOrigin;
  maxDistance: number;
  format: ExportFormat;
  preferLocal?: boolean;
}): Promise<void> {
  if (input.preferLocal) {
    downloadLocalKosExport(input);
    return;
  }

  try {
    const response = await fetch(buildBackendApiUrl(KOS_API_PATHS.EXPORT), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) {
      downloadLocalKosExport(input);
      return;
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const filename =
      disposition.match(/filename="(.+)"/)?.[1] ?? `kos-list.${input.format}`;
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(objectUrl);
  } catch {
    // Fallback to browser-side export when the Express server is offline.
    downloadLocalKosExport(input);
  }
}
