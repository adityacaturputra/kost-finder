import {
  Router,
  type Request,
  type Response,
  type Router as ExpressRouter,
} from "express";
import {
  DEFAULT_QUERIES,
  type KosItem,
  type KosOrigin,
} from "@kost-finder/shared";
import { acquireBrowser, releaseBrowser } from "../lib/browser.js";
import {
  createPage,
  geocodePlace,
  readPlaceDetails,
  readPlaceReviews,
  renderMarkdown,
  type GeocodeResult,
  type KosDetails,
  type KosReviewsResult,
} from "../lib/core.js";
import {
  JobCapacityError,
  SseLimitError,
  type JobManager,
  type SequencedSseEvent,
} from "../lib/jobs.js";

export interface KosScraperService {
  geocode: (query: string) => Promise<GeocodeResult | null>;
  detail: (
    url: string,
    limit: number,
  ) => Promise<{ details: KosDetails; reviews: KosReviewsResult }>;
}

export function createDefaultScraperService(): KosScraperService {
  return {
    async geocode(query: string) {
      const browser = await acquireBrowser();
      let page: Awaited<ReturnType<typeof createPage>> | null = null;
      try {
        page = await createPage(browser);
        return await geocodePlace(page, query);
      } finally {
        await page?.close().catch(() => {});
        releaseBrowser();
      }
    },
    async detail(url: string, limit: number) {
      const browser = await acquireBrowser();
      let page: Awaited<ReturnType<typeof createPage>> | null = null;
      try {
        page = await createPage(browser);
        const details = await readPlaceDetails(page, url);
        const reviews = await readPlaceReviews(page, url, limit);
        return { details, reviews };
      } finally {
        await page?.close().catch(() => {});
        releaseBrowser();
      }
    },
  };
}

/** Ekstrak koordinat dari URL Google Maps yang di-paste user. */
function coordsFromMapsUrl(input: string) {
  const bang = input.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bang) return { lat: Number(bang[1]), lng: Number(bang[2]) };
  const at = input.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) return { lat: Number(at[1]), lng: Number(at[2]) };
  return null;
}

function writeSseEvent(res: Response, sequenced: SequencedSseEvent) {
  if (res.writableEnded || res.destroyed) return;
  res.write(
    `id: ${sequenced.seq}\nevent: ${sequenced.event.event}\ndata: ${JSON.stringify(sequenced.event.data)}\n\n`,
  );
}

function isTerminalSseEvent(eventName: SequencedSseEvent["event"]["event"]): boolean {
  return (
    eventName === "done" ||
    eventName === "job_error" ||
    eventName === "cancelled"
  );
}

export interface CreateKosRouterOptions {
  jobManager: JobManager;
  scraper?: KosScraperService;
  heartbeatIntervalMs?: number;
}

export function createKosRouter(options: CreateKosRouterOptions): ExpressRouter {
  const router: ExpressRouter = Router();
  const { jobManager } = options;
  const scraper = options.scraper ?? createDefaultScraperService();
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 15_000;

  /** Buat job pencarian baru; berjalan di background dengan antrean concurrency. */
  router.post("/jobs", (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawOrigin = (body.origin ?? {}) as Record<string, unknown>;
      const lat = Number(rawOrigin.lat);
      const lng = Number(rawOrigin.lng);

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        res.status(400).json({
          success: false,
          error: "origin.lat / origin.lng tidak valid.",
        });
        return;
      }

      const rawMaxDistance = Number(body.maxDistance ?? 5000);
      const maxDistance = Number.isFinite(rawMaxDistance)
        ? Math.min(Math.max(rawMaxDistance, 200), 50_000)
        : 5000;

      const queries = Array.isArray(body.queries)
        ? body.queries.map((q) => String(q).trim()).filter(Boolean)
        : DEFAULT_QUERIES;

      const job = jobManager.createJob({
        origin: {
          label: String(rawOrigin.label ?? "Lokasi kustom"),
          lat,
          lng,
        },
        maxDistance,
        queries: queries.length > 0 ? queries.slice(0, 15) : DEFAULT_QUERIES,
      });

      res.status(201).json({
        success: true,
        id: job.id,
        job,
      });
    } catch (error) {
      if (error instanceof JobCapacityError) {
        res.status(error.statusCode).json({
          success: false,
          error: error.message,
        });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ success: false, error: message });
    }
  });

  /** Daftar job terakhir (ringkas). */
  router.get("/jobs", (_req: Request, res: Response) => {
    const jobs = jobManager.listJobs().map((job) => ({
      id: job.id,
      status: job.status,
      createdAt: job.createdAt,
      origin: job.origin,
      maxDistance: job.maxDistance,
      total: job.items.length,
    }));
    res.json({ success: true, jobs });
  });

  /** Snapshot status + hasil job (fallback non-SSE / debug). */
  router.get("/jobs/:id", (req: Request, res: Response) => {
    const id = String(req.params.id);
    const job = jobManager.getJob(id);

    if (!job) {
      res.status(404).json({
        success: false,
        error: "Job tidak ditemukan (mungkin sudah kedaluwarsa).",
      });
      return;
    }

    const withItems = req.query.items !== "0";

    res.json({
      success: true,
      job: {
        id: job.id,
        status: job.status,
        createdAt: job.createdAt,
        finishedAt: job.finishedAt ?? null,
        origin: job.origin,
        maxDistance: job.maxDistance,
        queries: job.queries,
        progress: job.progress,
        log: job.log.slice(-40),
        error: job.error ?? null,
        total: job.items.length,
        items: withItems ? job.items : [],
      },
    });
  });

  /** Batalkan job yang sedang antre atau berjalan. */
  router.delete("/jobs/:id", (req: Request, res: Response) => {
    const id = String(req.params.id);
    const cancelled = jobManager.cancelJob(id);
    if (!cancelled) {
      res.status(404).json({
        success: false,
        error: "Job tidak ditemukan (mungkin sudah kedaluwarsa).",
      });
      return;
    }

    res.json({
      success: true,
      id: cancelled.id,
      status: cancelled.status,
    });
  });

  /** Stream progres & hasil kosan secara inkremental lewat Server-Sent Events (SSE). */
  router.get("/jobs/:id/stream", (req: Request, res: Response) => {
    const id = String(req.params.id);
    const rawLastEventId =
      req.header("last-event-id") ??
      (typeof req.query.lastEventId === "string" ? req.query.lastEventId : undefined);
    const parsedLastEventId =
      rawLastEventId !== undefined && /^\d+$/.test(rawLastEventId.trim())
        ? Number(rawLastEventId.trim())
        : undefined;

    let cleanedUp = false;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let unsubscribe = () => {};

    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      unsubscribe();
    };

    const listener = (sequenced: SequencedSseEvent) => {
      if (cleanedUp || res.writableEnded || res.destroyed) {
        cleanup();
        return;
      }
      writeSseEvent(res, sequenced);
      if (isTerminalSseEvent(sequenced.event.event)) {
        cleanup();
        if (!res.writableEnded) {
          res.end();
        }
      }
    };

    let subscription;
    try {
      subscription = jobManager.subscribe(id, listener, parsedLastEventId);
    } catch (error) {
      if (error instanceof SseLimitError) {
        res.status(error.statusCode).json({
          success: false,
          error: error.message,
        });
        return;
      }
      throw error;
    }

    if (!subscription) {
      res.status(404).json({
        success: false,
        error: "Job tidak ditemukan (mungkin sudah kedaluwarsa).",
      });
      return;
    }

    unsubscribe = subscription.unsubscribe;

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    res.write("retry: 3000\n\n");

    for (const initial of subscription.initialEvents) {
      writeSseEvent(res, initial);
    }

    if (subscription.isTerminal) {
      cleanup();
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    heartbeatTimer = setInterval(() => {
      if (cleanedUp || res.writableEnded || res.destroyed) {
        cleanup();
        return;
      }
      res.write(": heartbeat\n\n");
    }, heartbeatIntervalMs);
    heartbeatTimer.unref?.();

    req.on("aborted", cleanup);
    req.on("close", cleanup);
    res.on("close", cleanup);
    res.on("error", cleanup);
  });

  /** Cari koordinat lokasi acuan dari URL Google Maps atau nama tempat. */
  router.post("/geocode", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const query = String(body.query ?? "").trim();

      if (!query) {
        res.status(400).json({
          success: false,
          error: "Query tempat wajib diisi.",
        });
        return;
      }

      // 1) User paste URL Google Maps → ambil koordinat langsung tanpa browser.
      if (/^https?:\/\//i.test(query)) {
        const coords = coordsFromMapsUrl(query);
        if (coords) {
          const labelMatch = query.match(/\/maps\/place\/([^/@?]+)/);
          res.json({
            success: true,
            origin: {
              label: labelMatch
                ? decodeURIComponent(labelMatch[1].replace(/\+/g, " "))
                : "Lokasi dari URL",
              lat: coords.lat,
              lng: coords.lng,
            },
          });
          return;
        }
      }

      // 2) Cari lewat Google Maps / Nominatim fallback.
      const found = await scraper.geocode(query);
      if (!found) {
        res.status(404).json({
          success: false,
          error: "Tempat tidak ditemukan di Google Maps.",
        });
        return;
      }

      res.json({
        success: true,
        origin: {
          label: found.label,
          lat: found.lat,
          lng: found.lng,
          address: found.address,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ success: false, error: message });
    }
  });

  /** Detail lengkap + ulasan untuk satu kosan (dipanggil saat user buka detail). */
  router.post("/detail", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const url = String(body.url ?? "").trim();
      const rawLimit = Number(body.limit ?? 8);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(Math.floor(rawLimit), 1), 20)
        : 8;

      if (!/^https?:\/\//i.test(url)) {
        res.status(400).json({
          success: false,
          error: "url tidak valid.",
        });
        return;
      }

      const { details, reviews } = await scraper.detail(url, limit);
      res.json({
        success: true,
        details,
        reviews,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ success: false, error: message });
    }
  });

  /** Export hasil pencarian ke Markdown atau JSON. */
  router.post("/export", (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const items = (Array.isArray(body.items) ? body.items : []) as KosItem[];
      const format = body.format === "json" ? "json" : "md";
      const origin = (body.origin ?? {
        label: "Lokasi",
        lat: 0,
        lng: 0,
      }) as KosOrigin;
      const maxDistance = Number(body.maxDistance ?? 5000);

      if (items.length === 0) {
        res.status(400).json({
          success: false,
          error: "Tidak ada data untuk diexport.",
        });
        return;
      }

      const slug =
        String(origin.label ?? "kos")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 40) || "kos";
      const stamp = new Date().toISOString().slice(0, 10);

      if (format === "json") {
        const payload = {
          generatedAt: new Date().toISOString(),
          origin,
          maxDistance,
          total: items.length,
          items,
        };
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="kos-${slug}-${stamp}.json"`,
        );
        res.send(JSON.stringify(payload, null, 2));
        return;
      }

      const markdown = renderMarkdown(items, {
        origin,
        originLabel: origin.label,
        maxDistance,
      });

      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="kos-${slug}-${stamp}.md"`,
      );
      res.send(markdown);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ success: false, error: message });
    }
  });

  return router;
}
