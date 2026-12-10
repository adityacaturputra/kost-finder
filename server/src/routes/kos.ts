import {
  Router,
  type Request,
  type Response,
  type Router as ExpressRouter,
} from "express";
import {
  HTTP_ERROR_MESSAGES,
  KOS_ROUTER_PATHS,
  sendJsonError,
  toErrorMessage,
} from "../lib/http.js";
import { JobCapacityError, type JobManager } from "../lib/jobs.js";
import {
  buildExportFile,
  parseCreateJobBody,
  parseDetailBody,
  parseExportBody,
  parseOriginFromMapsUrl,
} from "../lib/kos-validators.js";
import {
  createDefaultScraperService,
  type KosScraperService,
} from "../lib/scraper-service.js";
import { SSE_CONFIG, streamJobSse } from "../lib/sse.js";

export { createDefaultScraperService, type KosScraperService };

export interface CreateKosRouterOptions {
  jobManager: JobManager;
  scraper?: KosScraperService;
  heartbeatIntervalMs?: number;
}

export function createKosRouter(options: CreateKosRouterOptions): ExpressRouter {
  const router: ExpressRouter = Router();
  const { jobManager } = options;
  const scraper = options.scraper ?? createDefaultScraperService();
  const heartbeatIntervalMs =
    options.heartbeatIntervalMs ?? SSE_CONFIG.DEFAULT_HEARTBEAT_MS;

  /** Create a new search job running in the background with concurrency queueing. */
  router.post(KOS_ROUTER_PATHS.JOBS, (req: Request, res: Response) => {
    try {
      const parsed = parseCreateJobBody(req.body);
      if (!parsed.ok) {
        sendJsonError(res, 400, parsed.error);
        return;
      }
      const job = jobManager.createJob(parsed.data);
      res.status(201).json({ success: true, id: job.id, job });
    } catch (error) {
      if (error instanceof JobCapacityError) {
        sendJsonError(res, error.statusCode, error.message);
        return;
      }
      sendJsonError(res, 500, toErrorMessage(error));
    }
  });

  /** List recent jobs (summary view). */
  router.get(KOS_ROUTER_PATHS.JOBS, (_req: Request, res: Response) => {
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

  /** Return full job status and items snapshot (non-SSE fallback / debug). */
  router.get(KOS_ROUTER_PATHS.JOB_BY_ID, (req: Request, res: Response) => {
    const job = jobManager.getJob(String(req.params.id));
    if (!job) {
      sendJsonError(res, 404, HTTP_ERROR_MESSAGES.JOB_NOT_FOUND);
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

  /** Cancel a queued or running job. */
  router.delete(KOS_ROUTER_PATHS.JOB_BY_ID, (req: Request, res: Response) => {
    const cancelled = jobManager.cancelJob(String(req.params.id));
    if (!cancelled) {
      sendJsonError(res, 404, HTTP_ERROR_MESSAGES.JOB_NOT_FOUND);
      return;
    }
    res.json({ success: true, id: cancelled.id, status: cancelled.status });
  });

  /** Stream search progress and kos items incrementally via Server-Sent Events (SSE). */
  router.get(KOS_ROUTER_PATHS.JOB_STREAM, (req: Request, res: Response) => {
    streamJobSse(req, res, {
      jobId: String(req.params.id),
      jobManager,
      heartbeatIntervalMs,
    });
  });

  /** Resolve reference origin coordinates from a Google Maps URL or place name. */
  router.post(KOS_ROUTER_PATHS.GEOCODE, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const query = String(body.query ?? "").trim();
      if (!query) {
        sendJsonError(res, 400, HTTP_ERROR_MESSAGES.QUERY_REQUIRED);
        return;
      }

      const directOrigin = parseOriginFromMapsUrl(query);
      if (directOrigin) {
        res.json({ success: true, origin: directOrigin });
        return;
      }

      const found = await scraper.geocode(query);
      if (!found) {
        sendJsonError(res, 404, HTTP_ERROR_MESSAGES.PLACE_NOT_FOUND);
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
      sendJsonError(res, 500, toErrorMessage(error));
    }
  });

  /** Fetch full place details and reviews for a single listing (on-demand). */
  router.post(KOS_ROUTER_PATHS.DETAIL, async (req: Request, res: Response) => {
    try {
      const parsed = parseDetailBody(req.body);
      if (!parsed.ok) {
        sendJsonError(res, 400, parsed.error);
        return;
      }
      const { details, reviews } = await scraper.detail(
        parsed.data.url,
        parsed.data.limit,
      );
      res.json({ success: true, details, reviews });
    } catch (error) {
      sendJsonError(res, 500, toErrorMessage(error));
    }
  });

  /** Export search results as Markdown or JSON. */
  router.post(KOS_ROUTER_PATHS.EXPORT, (req: Request, res: Response) => {
    try {
      const parsed = parseExportBody(req.body);
      if (!parsed.ok) {
        sendJsonError(res, 400, parsed.error);
        return;
      }
      const file = buildExportFile(parsed.data);
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
      res.send(file.content);
    } catch (error) {
      sendJsonError(res, 500, toErrorMessage(error));
    }
  });

  return router;
}
