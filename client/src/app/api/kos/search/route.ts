import {
  DEFAULT_QUERIES,
  KOS_JOB_STATUS,
  KOS_PROVIDER,
  KOS_SSE_EVENT,
  KOS_SSE_ITEM_MODE,
  type KosJob,
  type KosOrigin,
  type KosSseEvent,
} from "@kost-finder/shared";
import {
  formatSseFrame,
  getNextGmapsService,
  toRouteErrorMessage,
} from "@/lib/server/gmaps-service";

export const dynamic = "force-dynamic";

function parseSearchRequest(body: unknown):
  | {
      ok: true;
      origin: KosOrigin;
      maxDistance: number;
      queries: string[];
      wideSearch: boolean;
    }
  | { ok: false; error: string } {
  const record =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const rawOrigin =
    record.origin && typeof record.origin === "object"
      ? (record.origin as Record<string, unknown>)
      : {};
  const lat = Number(rawOrigin.lat);
  const lng = Number(rawOrigin.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, error: "origin.lat / origin.lng tidak valid." };
  }

  const rawMaxDistance = Number(record.maxDistance ?? 5000);
  const maxDistance = Number.isFinite(rawMaxDistance)
    ? Math.min(Math.max(rawMaxDistance, 200), 50_000)
    : 5000;

  const parsedQueries = Array.isArray(record.queries)
    ? record.queries.map((q) => String(q).trim()).filter(Boolean)
    : [];
  const queries =
    parsedQueries.length > 0 ? parsedQueries.slice(0, 15) : [...DEFAULT_QUERIES];

  return {
    ok: true,
    origin: { label: String(rawOrigin.label ?? "Lokasi kustom"), lat, lng },
    maxDistance,
    queries,
    wideSearch: Boolean(record.wideSearch),
  };
}

/**
 * Stateless single-request SSE endpoint for Google Places API (New) searches.
 * Safe for Vercel Serverless functions without relying on cross-request memory or Chromium.
 */
export async function POST(request: Request) {
  const service = getNextGmapsService();
  if (!service) {
    return Response.json(
      {
        success: false,
        error: "GMAPS_API_KEY belum dikonfigurasi di Next.js server.",
      },
      { status: 400 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = parseSearchRequest(body);
  if (!parsed.ok) {
    return Response.json({ success: false, error: parsed.error }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const jobId = `next-${crypto.randomUUID()}`;
  const initialJob: KosJob = {
    id: jobId,
    createdAt: Date.now(),
    status: KOS_JOB_STATUS.SEARCHING,
    provider: KOS_PROVIDER.GMAPS_API,
    wideSearch: parsed.wideSearch,
    origin: parsed.origin,
    maxDistance: parsed.maxDistance,
    queries: parsed.queries,
    progress: {
      phase: "search",
      message: "Menghubungi Google Maps API…",
      queryIndex: 0,
      queryTotal: parsed.queries.length,
    },
    items: [],
    log: [],
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let seq = 1;
      let totalFound = 0;
      let closed = false;

      const emit = (event: KosSseEvent) => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(formatSseFrame(seq++, event)));
        } catch {
          closed = true;
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed by client disconnect.
        }
      };

      try {
        emit({ event: KOS_SSE_EVENT.SNAPSHOT, data: { job: initialJob } });

        await service.searchPlaces({
          origin: parsed.origin,
          maxDistance: parsed.maxDistance,
          queries: parsed.queries,
          wideSearch: parsed.wideSearch,
          signal: request.signal,
          onItem: (item) => {
            totalFound += 1;
            emit({
              event: KOS_SSE_EVENT.ITEM,
              data: { item, mode: KOS_SSE_ITEM_MODE.FOUND, total: totalFound },
            });
          },
          onProgress: (progress) => {
            emit({ event: KOS_SSE_EVENT.PROGRESS, data: { progress } });
          },
          onLog: (line) => {
            emit({ event: KOS_SSE_EVENT.LOG, data: { line } });
          },
        });

        if (request.signal.aborted) {
          close();
          return;
        }

        const finishedAt = Date.now();
        emit({
          event: KOS_SSE_EVENT.DONE,
          data: {
            status: KOS_JOB_STATUS.DONE,
            progress: {
              phase: KOS_JOB_STATUS.DONE,
              message: `Selesai — ${totalFound} kosan`,
              done: totalFound,
              total: totalFound,
            },
            total: totalFound,
            finishedAt,
          },
        });
      } catch (error) {
        if (!request.signal.aborted) {
          const message = toRouteErrorMessage(error);
          const finishedAt = Date.now();
          emit({
            event: KOS_SSE_EVENT.JOB_ERROR,
            data: {
              status: KOS_JOB_STATUS.ERROR,
              error: message,
              progress: { phase: KOS_JOB_STATUS.ERROR, message },
              finishedAt,
            },
          });
        }
      } finally {
        close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
