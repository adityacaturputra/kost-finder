import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import helmet from "helmet";
import { KOS_API_PATHS } from "@kost-finder/shared";
import { closeBrowser } from "./lib/browser.js";
import {
  CorsOriginError,
  createCorsMiddleware,
  isOriginAllowed,
  normalizeOrigin,
  parseFrontendOrigins,
} from "./lib/cors.js";
import { loadServerEnvironment } from "./lib/env.js";
import { JobManager } from "./lib/jobs.js";
import {
  createDefaultProviderFactory,
  type KosProviderFactory,
} from "./lib/providers/index.js";
import { createKosRouter, type KosScraperService } from "./routes/kos.js";

export { isOriginAllowed, loadServerEnvironment, parseFrontendOrigins };

export interface CreateAppOptions {
  jobManager?: JobManager;
  providerFactory?: KosProviderFactory;
  scraper?: KosScraperService;
  heartbeatIntervalMs?: number;
  allowedOrigins?: string[];
  enableLogging?: boolean;
}

export function createApp(options: CreateAppOptions = {}): Express {
  loadServerEnvironment();

  const app: Express = express();
  const providerFactory =
    options.providerFactory ??
    createDefaultProviderFactory(
      options.scraper ? { scraper: options.scraper, env: {} } : {},
    );
  const jobManager =
    options.jobManager ??
    new JobManager({ runner: providerFactory.createJobRunner() });
  const allowedOrigins = (options.allowedOrigins ?? parseFrontendOrigins()).map(
    normalizeOrigin,
  );
  const enableLogging =
    options.enableLogging ?? process.env.NODE_ENV !== "test";

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(createCorsMiddleware(allowedOrigins));
  app.use(express.json({ limit: "10mb" }));

  if (enableLogging) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      const start = Date.now();
      res.on("finish", () => {
        console.log(
          `[${new Date().toISOString()}] ${req.method} ${req.path} -> ${res.statusCode} (${Date.now() - start}ms)`,
        );
      });
      next();
    });
  }

  const sendHealth = (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      status: "ok",
      service: "kost-finder-server",
      timestamp: new Date().toISOString(),
      providers: providerFactory.getAvailability(),
      ...jobManager.getStats(),
    });
  };

  // Root `/` also returns 200 OK for Hugging Face Spaces Docker SDK healthchecks.
  app.get("/", sendHealth);
  app.get(KOS_API_PATHS.HEALTH, sendHealth);

  app.use(
    "/api/kos",
    createKosRouter({
      jobManager,
      providerFactory,
      heartbeatIntervalMs: options.heartbeatIntervalMs,
    }),
  );

  app.use((req: Request, res: Response) => {
    res.status(404).json({ success: false, error: "Not found", path: req.path });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof CorsOriginError) {
      res.status(err.statusCode).json({ success: false, error: err.message });
      return;
    }

    if (enableLogging) {
      console.error("[Error]", err.stack);
    }
    res.status(500).json({
      success: false,
      error: "Internal server error",
      message: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  });

  return app;
}

export function startServer(app: Express = createApp()) {
  const port = Number(process.env.PORT || 3001);
  const host = process.env.HOST || "0.0.0.0";
  const origins = parseFrontendOrigins().join(", ");
  const availability = createDefaultProviderFactory().getAvailability();
  const providersLabel = availability.providers.gmaps_api.available
    ? `gmaps_api + scraper (default: ${availability.defaultProvider})`
    : `scraper only (set GMAPS_API_KEY to enable API)`;

  const server = app.listen(port, host, () => {
    console.log(`
╔════════════════════════════════════════════════════════════╗
║              Kost Finder Backend Server                    ║
╠════════════════════════════════════════════════════════════╣
║  Listen:      ${`${host}:${port}`.padEnd(45)}║
║  Frontend:    ${origins.slice(0, 45).padEnd(45)}║
║  Providers:   ${providersLabel.slice(0, 45).padEnd(45)}║
║  Environment: ${(process.env.NODE_ENV || "development").padEnd(45)}║
╚════════════════════════════════════════════════════════════╝
`);
  });

  const shutdown = async () => {
    await closeBrowser().catch(() => {});
    server.closeAllConnections?.();
    server.close(() => {
      process.exit(0);
    });
  };

  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());

  return server;
}
