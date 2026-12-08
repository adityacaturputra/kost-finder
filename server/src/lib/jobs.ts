/**
 * Manajemen job in-memory + antrean concurrency + pub/sub SSE inkremental.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import {
  MAX_JOB_LOG_LINES,
  isTerminalJobStatus,
  type KosItem,
  type KosJob,
  type KosJobStatus,
  type KosOrigin,
  type KosProgress,
  type KosSseEvent,
} from "@kost-finder/shared";

export interface SequencedSseEvent {
  seq: number;
  event: KosSseEvent;
}

export interface JobRunContext {
  signal: AbortSignal;
  setStatus: (status: KosJobStatus, progress: KosProgress) => void;
  setProgress: (progress: KosProgress) => void;
  upsertItem: (item: KosItem, mode?: "found" | "updated") => void;
  pushLog: (line: string) => void;
}

export type JobRunner = (job: KosJob, ctx: JobRunContext) => Promise<void>;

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

interface ManagedJob {
  job: KosJob;
  abortController: AbortController;
  emitter: EventEmitter;
  events: SequencedSseEvent[];
  nextSeq: number;
  sseClients: number;
}

function parsePositiveInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export function resolveJobLimits(env: NodeJS.ProcessEnv = process.env): JobManagerLimits {
  return {
    maxConcurrentJobs: parsePositiveInt(env.MAX_CONCURRENT_JOBS, 2, 1, 10),
    maxQueuedJobs: parsePositiveInt(env.MAX_QUEUED_JOBS, 5, 0, 50),
    maxStoredJobs: parsePositiveInt(env.MAX_STORED_JOBS, 20, 5, 200),
    jobTtlMs: parsePositiveInt(env.JOB_TTL_MS, 1000 * 60 * 60, 10_000, 1000 * 60 * 60 * 24),
    maxSseClientsPerJob: parsePositiveInt(env.MAX_SSE_CLIENTS_PER_JOB, 10, 1, 100),
    eventHistoryLimit: parsePositiveInt(env.JOB_EVENT_HISTORY_LIMIT, 1000, 50, 5000),
  };
}

export interface CreateJobInput {
  origin: KosOrigin;
  maxDistance: number;
  queries: string[];
}

export interface SubscribeResult {
  initialEvents: SequencedSseEvent[];
  isTerminal: boolean;
  unsubscribe: () => void;
}

export class JobManager {
  private readonly store = new Map<string, ManagedJob>();
  private readonly activeJobIds = new Set<string>();
  private readonly queue: string[] = [];
  private readonly limits: JobManagerLimits;
  private readonly runner: JobRunner;

  constructor(options: {
    runner: JobRunner;
    limits?: Partial<JobManagerLimits>;
  }) {
    this.runner = options.runner;
    this.limits = {
      ...resolveJobLimits(),
      ...options.limits,
    };
  }

  getLimits(): JobManagerLimits {
    return { ...this.limits };
  }

  getStats() {
    let totalSseClients = 0;
    for (const managed of this.store.values()) {
      totalSseClients += managed.sseClients;
    }
    return {
      activeJobs: this.activeJobIds.size,
      queuedJobs: this.queue.length,
      storedJobs: this.store.size,
      totalSseClients,
      limits: this.getLimits(),
    };
  }

  private prune() {
    const now = Date.now();
    for (const [id, managed] of this.store) {
      if (
        now - managed.job.createdAt > this.limits.jobTtlMs &&
        isTerminalJobStatus(managed.job.status) &&
        managed.sseClients === 0
      ) {
        this.store.delete(id);
      }
    }

    while (this.store.size > this.limits.maxStoredJobs) {
      const oldest = [...this.store.values()]
        .filter((m) => isTerminalJobStatus(m.job.status) && m.sseClients === 0)
        .sort((a, b) => a.job.createdAt - b.job.createdAt)[0];
      if (!oldest) break;
      this.store.delete(oldest.job.id);
    }
  }

  private cloneJob(job: KosJob): KosJob {
    return {
      ...job,
      origin: { ...job.origin },
      queries: [...job.queries],
      progress: { ...job.progress },
      items: job.items.map((item) => ({ ...item })),
      log: [...job.log],
    };
  }

  private publish(managed: ManagedJob, event: KosSseEvent) {
    const seq = managed.nextSeq++;
    const sequenced: SequencedSseEvent = { seq, event };
    managed.events.push(sequenced);
    if (managed.events.length > this.limits.eventHistoryLimit) {
      managed.events.shift();
    }
    managed.emitter.emit("event", sequenced);
  }

  createJob(input: CreateJobInput): KosJob {
    this.prune();

    if (
      this.activeJobIds.size >= this.limits.maxConcurrentJobs &&
      this.queue.length >= this.limits.maxQueuedJobs
    ) {
      throw new JobCapacityError(
        `Server sedang sibuk (${this.activeJobIds.size} berjalan, ${this.queue.length} antre). Coba lagi beberapa saat lagi.`,
      );
    }

    const queuePosition =
      this.activeJobIds.size >= this.limits.maxConcurrentJobs
        ? this.queue.length + 1
        : 0;

    const job: KosJob = {
      id: randomUUID(),
      createdAt: Date.now(),
      status: "queued",
      origin: { ...input.origin },
      maxDistance: input.maxDistance,
      queries: [...input.queries],
      progress: {
        phase: "queued",
        message:
          queuePosition > 0
            ? `Menunggu antrean (posisi #${queuePosition})…`
            : "Menunggu antrean",
      },
      items: [],
      log: [],
    };

    const emitter = new EventEmitter();
    emitter.setMaxListeners(this.limits.maxSseClientsPerJob + 5);

    const managed: ManagedJob = {
      job,
      abortController: new AbortController(),
      emitter,
      events: [],
      nextSeq: 1,
      sseClients: 0,
    };

    this.store.set(job.id, managed);
    this.queue.push(job.id);
    this.pumpQueue();

    return this.cloneJob(job);
  }

  getJob(id: string): KosJob | undefined {
    const managed = this.store.get(id);
    return managed ? this.cloneJob(managed.job) : undefined;
  }

  listJobs(): KosJob[] {
    return [...this.store.values()]
      .sort((a, b) => b.job.createdAt - a.job.createdAt)
      .map((m) => this.cloneJob(m.job));
  }

  cancelJob(id: string): KosJob | undefined {
    const managed = this.store.get(id);
    if (!managed) return undefined;
    if (isTerminalJobStatus(managed.job.status)) {
      return this.cloneJob(managed.job);
    }

    const queueIndex = this.queue.indexOf(id);
    if (queueIndex >= 0) {
      this.queue.splice(queueIndex, 1);
    }

    const finishedAt = Date.now();
    managed.job.status = "cancelled";
    managed.job.finishedAt = finishedAt;
    managed.job.progress = {
      ...managed.job.progress,
      phase: "cancelled",
      message: "Pencarian dibatalkan",
    };
    this.appendLog(managed, "Pencarian dibatalkan oleh pengguna");
    managed.abortController.abort();

    this.publish(managed, {
      event: "cancelled",
      data: {
        status: "cancelled",
        progress: { ...managed.job.progress },
        finishedAt,
      },
    });

    this.pumpQueue();
    return this.cloneJob(managed.job);
  }

  subscribe(
    id: string,
    listener: (event: SequencedSseEvent) => void,
    lastEventId?: number,
  ): SubscribeResult | undefined {
    const managed = this.store.get(id);
    if (!managed) return undefined;

    if (managed.sseClients >= this.limits.maxSseClientsPerJob) {
      throw new SseLimitError(
        `Terlalu banyak koneksi streaming aktif untuk job ini (maks ${this.limits.maxSseClientsPerJob}).`,
      );
    }

    const isTerminal = isTerminalJobStatus(managed.job.status);
    let initialEvents: SequencedSseEvent[];

    const oldestSeq = managed.events[0]?.seq ?? managed.nextSeq;
    const latestSeq = managed.nextSeq - 1;

    if (
      typeof lastEventId === "number" &&
      Number.isInteger(lastEventId) &&
      lastEventId > 0 &&
      lastEventId >= oldestSeq - 1 &&
      lastEventId <= latestSeq
    ) {
      initialEvents = managed.events.filter((e) => e.seq > lastEventId);
    } else {
      initialEvents = [
        {
          seq: latestSeq,
          event: {
            event: "snapshot",
            data: { job: this.cloneJob(managed.job) },
          },
        },
      ];
    }

    if (isTerminal) {
      return {
        initialEvents,
        isTerminal: true,
        unsubscribe: () => {},
      };
    }

    managed.sseClients += 1;
    let active = true;
    managed.emitter.on("event", listener);

    const unsubscribe = () => {
      if (!active) return;
      active = false;
      managed.emitter.off("event", listener);
      managed.sseClients = Math.max(0, managed.sseClients - 1);
    };

    return {
      initialEvents,
      isTerminal: false,
      unsubscribe,
    };
  }

  private appendLog(managed: ManagedJob, line: string) {
    const formatted = `${new Date().toLocaleTimeString("id-ID")} · ${line}`;
    managed.job.log.push(formatted);
    if (managed.job.log.length > MAX_JOB_LOG_LINES) {
      managed.job.log.shift();
    }
    this.publish(managed, {
      event: "log",
      data: { line: formatted },
    });
  }

  private pumpQueue() {
    while (
      this.activeJobIds.size < this.limits.maxConcurrentJobs &&
      this.queue.length > 0
    ) {
      const nextId = this.queue.shift();
      if (!nextId) break;
      const managed = this.store.get(nextId);
      if (!managed || isTerminalJobStatus(managed.job.status)) continue;

      this.activeJobIds.add(nextId);
      void this.executeManagedJob(managed);
    }
  }

  private async executeManagedJob(managed: ManagedJob): Promise<void> {
    const { job, abortController } = managed;

    const ctx: JobRunContext = {
      signal: abortController.signal,
      setStatus: (status, progress) => {
        if (isTerminalJobStatus(job.status) || abortController.signal.aborted) {
          return;
        }
        job.status = status;
        job.progress = { ...progress };
        this.publish(managed, {
          event: "status",
          data: {
            status,
            progress: { ...job.progress },
          },
        });
      },
      setProgress: (progress) => {
        if (isTerminalJobStatus(job.status) || abortController.signal.aborted) {
          return;
        }
        job.progress = { ...progress };
        this.publish(managed, {
          event: "progress",
          data: {
            progress: { ...job.progress },
          },
        });
      },
      upsertItem: (incoming, mode) => {
        if (isTerminalJobStatus(job.status) || abortController.signal.aborted) {
          return;
        }
        const index = job.items.findIndex((existing) => existing.id === incoming.id);
        let resolvedMode: "found" | "updated";
        let merged: KosItem;

        if (index >= 0) {
          merged = { ...job.items[index], ...incoming };
          job.items[index] = merged;
          resolvedMode = mode ?? "updated";
        } else {
          merged = { ...incoming };
          job.items.push(merged);
          job.items.sort((a, b) => a.distance - b.distance);
          resolvedMode = mode ?? "found";
        }

        this.publish(managed, {
          event: "item",
          data: {
            item: { ...merged },
            mode: resolvedMode,
            total: job.items.length,
          },
        });
      },
      pushLog: (line) => {
        if (isTerminalJobStatus(job.status) || abortController.signal.aborted) {
          return;
        }
        this.appendLog(managed, line);
      },
    };

    try {
      await this.runner(job, ctx);

      if (isTerminalJobStatus(job.status) || abortController.signal.aborted) {
        return;
      }

      const finishedAt = Date.now();
      job.status = "done";
      job.finishedAt = finishedAt;
      job.progress = {
        phase: "done",
        message: `Selesai — ${job.items.length} kosan`,
        done: job.items.length,
        total: job.items.length,
      };
      this.appendLog(managed, "Selesai");
      this.publish(managed, {
        event: "done",
        data: {
          status: "done",
          progress: { ...job.progress },
          total: job.items.length,
          finishedAt,
        },
      });
    } catch (error) {
      if (isTerminalJobStatus(job.status) || abortController.signal.aborted) {
        return;
      }

      const message = error instanceof Error ? error.message : String(error);
      const finishedAt = Date.now();
      job.status = "error";
      job.error = message;
      job.finishedAt = finishedAt;
      job.progress = {
        ...job.progress,
        phase: "error",
        message,
      };
      this.appendLog(managed, `Error: ${message}`);
      this.publish(managed, {
        event: "job_error",
        data: {
          status: "error",
          error: message,
          progress: { ...job.progress },
          finishedAt,
        },
      });
    } finally {
      this.activeJobIds.delete(job.id);
      this.pumpQueue();
    }
  }
}
