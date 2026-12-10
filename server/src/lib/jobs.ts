/**
 * In-memory job manager with FIFO concurrency queue and incremental SSE pub/sub.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import {
  KOS_JOB_STATUS,
  KOS_PROVIDER,
  KOS_SSE_EVENT,
  KOS_SSE_ITEM_MODE,
  isTerminalJobStatus,
  type KosItem,
  type KosJob,
  type KosSseItemMode,
} from "@kost-finder/shared";
import {
  JobCapacityError,
  SseLimitError,
  resolveJobLimits,
  type JobManagerLimits,
} from "./job-config.js";
import {
  appendJobLog,
  cloneJob,
  pruneManagedJobs,
  publishJobEvent,
  resolveInitialSseEvents,
} from "./job-events.js";
import {
  JOB_EVENT_CHANNEL,
  type CreateJobInput,
  type JobRunContext,
  type JobRunner,
  type ManagedJob,
  type SequencedSseEvent,
  type SubscribeResult,
} from "./job-types.js";

export {
  JobCapacityError,
  SseLimitError,
  resolveJobLimits,
  type CreateJobInput,
  type JobManagerLimits,
  type JobRunContext,
  type JobRunner,
  type SequencedSseEvent,
  type SubscribeResult,
};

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
    this.limits = { ...resolveJobLimits(), ...options.limits };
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

  createJob(input: CreateJobInput): KosJob {
    pruneManagedJobs(this.store, this.limits);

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
      status: KOS_JOB_STATUS.QUEUED,
      provider: input.provider ?? KOS_PROVIDER.SCRAPER,
      wideSearch: Boolean(input.wideSearch),
      origin: { ...input.origin },
      maxDistance: input.maxDistance,
      queries: [...input.queries],
      progress: {
        phase: KOS_JOB_STATUS.QUEUED,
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

    this.store.set(job.id, {
      job,
      abortController: new AbortController(),
      emitter,
      events: [],
      nextSeq: 1,
      sseClients: 0,
    });
    this.queue.push(job.id);
    this.pumpQueue();

    return cloneJob(job);
  }

  getJob(id: string): KosJob | undefined {
    const managed = this.store.get(id);
    return managed ? cloneJob(managed.job) : undefined;
  }

  listJobs(): KosJob[] {
    return [...this.store.values()]
      .sort((a, b) => b.job.createdAt - a.job.createdAt)
      .map((m) => cloneJob(m.job));
  }

  cancelJob(id: string): KosJob | undefined {
    const managed = this.store.get(id);
    if (!managed) return undefined;
    if (isTerminalJobStatus(managed.job.status)) {
      return cloneJob(managed.job);
    }

    const queueIndex = this.queue.indexOf(id);
    if (queueIndex >= 0) this.queue.splice(queueIndex, 1);

    const finishedAt = Date.now();
    managed.job.status = KOS_JOB_STATUS.CANCELLED;
    managed.job.finishedAt = finishedAt;
    managed.job.progress = {
      ...managed.job.progress,
      phase: KOS_JOB_STATUS.CANCELLED,
      message: "Pencarian dibatalkan",
    };
    appendJobLog(
      managed,
      "Pencarian dibatalkan oleh pengguna",
      this.limits.eventHistoryLimit,
    );
    managed.abortController.abort();

    publishJobEvent(
      managed,
      {
        event: KOS_SSE_EVENT.CANCELLED,
        data: {
          status: KOS_JOB_STATUS.CANCELLED,
          progress: { ...managed.job.progress },
          finishedAt,
        },
      },
      this.limits.eventHistoryLimit,
    );

    this.pumpQueue();
    return cloneJob(managed.job);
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
    const initialEvents = resolveInitialSseEvents(managed, lastEventId);

    if (isTerminal) {
      return { initialEvents, isTerminal: true, unsubscribe: () => {} };
    }

    managed.sseClients += 1;
    let active = true;
    managed.emitter.on(JOB_EVENT_CHANNEL.SSE, listener);

    const unsubscribe = () => {
      if (!active) return;
      active = false;
      managed.emitter.off(JOB_EVENT_CHANNEL.SSE, listener);
      managed.sseClients = Math.max(0, managed.sseClients - 1);
    };

    return { initialEvents, isTerminal: false, unsubscribe };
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

  private createRunContext(
    managed: ManagedJob,
    isInactive: () => boolean,
  ): JobRunContext {
    const { job, abortController } = managed;
    const historyLimit = this.limits.eventHistoryLimit;

    return {
      signal: abortController.signal,
      setStatus: (status, progress) => {
        if (isInactive()) return;
        job.status = status;
        job.progress = { ...progress };
        publishJobEvent(
          managed,
          { event: KOS_SSE_EVENT.STATUS, data: { status, progress: { ...job.progress } } },
          historyLimit,
        );
      },
      setProgress: (progress) => {
        if (isInactive()) return;
        job.progress = { ...progress };
        publishJobEvent(
          managed,
          { event: KOS_SSE_EVENT.PROGRESS, data: { progress: { ...job.progress } } },
          historyLimit,
        );
      },
      upsertItem: (incoming, mode) => {
        if (isInactive()) return;
        const index = job.items.findIndex((existing) => existing.id === incoming.id);
        let resolvedMode: KosSseItemMode;
        let merged: KosItem;

        if (index >= 0) {
          merged = { ...job.items[index], ...incoming };
          job.items[index] = merged;
          resolvedMode = mode ?? KOS_SSE_ITEM_MODE.UPDATED;
        } else {
          merged = { ...incoming };
          job.items.push(merged);
          job.items.sort((a, b) => a.distance - b.distance);
          resolvedMode = mode ?? KOS_SSE_ITEM_MODE.FOUND;
        }

        publishJobEvent(
          managed,
          {
            event: KOS_SSE_EVENT.ITEM,
            data: { item: { ...merged }, mode: resolvedMode, total: job.items.length },
          },
          historyLimit,
        );
      },
      pushLog: (line) => {
        if (isInactive()) return;
        appendJobLog(managed, line, historyLimit);
      },
    };
  }

  private async executeManagedJob(managed: ManagedJob): Promise<void> {
    const { job, abortController } = managed;
    const historyLimit = this.limits.eventHistoryLimit;
    const isInactive = () =>
      isTerminalJobStatus(job.status) || abortController.signal.aborted;

    try {
      await this.runner(job, this.createRunContext(managed, isInactive));
      if (isInactive()) return;

      const finishedAt = Date.now();
      job.status = KOS_JOB_STATUS.DONE;
      job.finishedAt = finishedAt;
      job.progress = {
        phase: KOS_JOB_STATUS.DONE,
        message: `Selesai — ${job.items.length} kosan`,
        done: job.items.length,
        total: job.items.length,
      };
      appendJobLog(managed, "Selesai", historyLimit);
      publishJobEvent(
        managed,
        {
          event: KOS_SSE_EVENT.DONE,
          data: {
            status: KOS_JOB_STATUS.DONE,
            progress: { ...job.progress },
            total: job.items.length,
            finishedAt,
          },
        },
        historyLimit,
      );
    } catch (error) {
      if (isInactive()) return;

      const message = error instanceof Error ? error.message : String(error);
      const finishedAt = Date.now();
      job.status = KOS_JOB_STATUS.ERROR;
      job.error = message;
      job.finishedAt = finishedAt;
      job.progress = { ...job.progress, phase: KOS_JOB_STATUS.ERROR, message };
      appendJobLog(managed, `Error: ${message}`, historyLimit);
      publishJobEvent(
        managed,
        {
          event: KOS_SSE_EVENT.JOB_ERROR,
          data: {
            status: KOS_JOB_STATUS.ERROR,
            error: message,
            progress: { ...job.progress },
            finishedAt,
          },
        },
        historyLimit,
      );
    } finally {
      this.activeJobIds.delete(job.id);
      this.pumpQueue();
    }
  }
}
