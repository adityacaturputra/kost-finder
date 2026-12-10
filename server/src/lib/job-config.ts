import { parseEnvInt } from "./env.js";

export interface JobManagerLimits {
  maxConcurrentJobs: number;
  maxQueuedJobs: number;
  maxStoredJobs: number;
  jobTtlMs: number;
  maxSseClientsPerJob: number;
  eventHistoryLimit: number;
}

export class JobCapacityError extends Error {
  readonly statusCode = 429;
  constructor(message: string) {
    super(message);
    this.name = "JobCapacityError";
  }
}

export class SseLimitError extends Error {
  readonly statusCode = 429;
  constructor(message: string) {
    super(message);
    this.name = "SseLimitError";
  }
}

/** Read concurrency, queue, TTL, and SSE limits from environment variables. */
export function resolveJobLimits(
  env: NodeJS.ProcessEnv = process.env,
): JobManagerLimits {
  return {
    maxConcurrentJobs: parseEnvInt(env.MAX_CONCURRENT_JOBS, 2, 1, 10),
    maxQueuedJobs: parseEnvInt(env.MAX_QUEUED_JOBS, 5, 0, 50),
    maxStoredJobs: parseEnvInt(env.MAX_STORED_JOBS, 20, 5, 200),
    jobTtlMs: parseEnvInt(
      env.JOB_TTL_MS,
      1000 * 60 * 60,
      10_000,
      1000 * 60 * 60 * 24,
    ),
    maxSseClientsPerJob: parseEnvInt(env.MAX_SSE_CLIENTS_PER_JOB, 10, 1, 100),
    eventHistoryLimit: parseEnvInt(env.JOB_EVENT_HISTORY_LIMIT, 1000, 50, 5000),
  };
}
