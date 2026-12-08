import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeBrowser } from "./lib/browser.js";
import { JobManager } from "./lib/jobs.js";
import { runKosJob } from "./lib/runner.js";
import { createKosRouter, type KosScraperService } from "./routes/kos.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function parseFrontendOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const configuredOrigins = [env.FRONTEND_URL, env.FRONTEND_ORIGINS]
    .flatMap((value) => String(value || "").split(","))
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (configuredOrigins.length > 0) {
    return Array.from(new Set(configuredOrigins));
  }

  return ["http://localhost:3000", "http://127.0.0.1:3000"];
}

export function loadServerEnvironment(): void {
  const serverDir = path.resolve(__dirname, "..");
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

export interface CreateAppOptions {
  jobManager?: JobManager;
  scraper?: KosScraperService;
  heartbeatIntervalMs?: number;
  allowedOrigins?: string[];
  enableLogging?: boolean;
}

export function isOriginAllowed(
  origin: string,
  allowedPatterns: readonly string[],
): boolean {
  const normalized = origin.replace(/\/+$/, "");
  for (const pattern of allowedPatterns) {
    const cleanPattern = pattern.replace(/\/+$/, "");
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

export function createApp(options: CreateAppOptions = {}): Express {
  loadServerEnvironment();

  const app: Express = express();
  const jobManager = options.jobManager ?? new JobManager({ runner: runKosJob });
  const allowedOrigins = (options.allowedOrigins ?? parseFrontendOrigins()).map(
    (origin) => origin.replace(/\/+$/, ""),
  );
  const enableLogging =
    options.enableLogging ?? process.env.NODE_ENV !== "test";

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || isOriginAllowed(origin, allowedOrigins)) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      methods: ["GET", "POST", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Last-Event-ID"],
      exposedHeaders: ["Content-Disposition"],
      credentials: true,
    }),
  );

  app.use(express.json({ limit: "10mb" }));

  if (enableLogging) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      const start = Date.now();
      res.on("finish", () => {
        const durationMs = Date.now() - start;
        console.log(
          `[${new Date().toISOString()}] ${req.method} ${req.path} -> ${res.statusCode} (${durationMs}ms)`,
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
      ...jobManager.getStats(),
    });
  };

  // Root `/` juga mengembalikan 200 OK untuk healthcheck Hugging Face Spaces Docker SDK.
  app.get("/", sendHealth);
  app.get("/health", sendHealth);

  app.use(
    "/api/kos",
    createKosRouter({
      jobManager,
      scraper: options.scraper,
      heartbeatIntervalMs: options.heartbeatIntervalMs,
    }),
  );

  app.use((req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: "Not found",
      path: req.path,
    });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message.startsWith("CORS blocked")) {
      res.status(403).json({
        success: false,
        error: err.message,
      });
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

  const server = app.listen(port, host, () => {
    console.log(`
╔════════════════════════════════════════════════════════════╗
║              Kost Finder Backend Server                    ║
╠════════════════════════════════════════════════════════════╣
║  Listen:      ${`${host}:${port}`.padEnd(45)}║
║  Frontend:    ${origins.slice(0, 45).padEnd(45)}║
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
