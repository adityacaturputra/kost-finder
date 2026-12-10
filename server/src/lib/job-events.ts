import {
  KOS_SSE_EVENT,
  MAX_JOB_LOG_LINES,
  isTerminalJobStatus,
  type KosJob,
  type KosSseEvent,
} from "@kost-finder/shared";
import type { JobManagerLimits } from "./job-config.js";
import {
  JOB_EVENT_CHANNEL,
  type ManagedJob,
  type SequencedSseEvent,
} from "./job-types.js";

/** Create a defensive copy of KosJob so callers cannot mutate internal state. */
export function cloneJob(job: KosJob): KosJob {
  return {
    ...job,
    origin: { ...job.origin },
    queries: [...job.queries],
    progress: { ...job.progress },
    items: job.items.map((item) => ({ ...item })),
    log: [...job.log],
  };
}

/** Append an event to the ring buffer and broadcast it to active SSE subscribers. */
export function publishJobEvent(
  managed: ManagedJob,
  event: KosSseEvent,
  historyLimit: number,
): void {
  const seq = managed.nextSeq++;
  const sequenced: SequencedSseEvent = { seq, event };
  managed.events.push(sequenced);
  if (managed.events.length > historyLimit) {
    managed.events.shift();
  }
  managed.emitter.emit(JOB_EVENT_CHANNEL.SSE, sequenced);
}

/** Append a timestamped log line to the job and publish it as an SSE `log` event. */
export function appendJobLog(
  managed: ManagedJob,
  line: string,
  historyLimit: number,
): void {
  const formatted = `${new Date().toLocaleTimeString("id-ID")} · ${line}`;
  managed.job.log.push(formatted);
  if (managed.job.log.length > MAX_JOB_LOG_LINES) {
    managed.job.log.shift();
  }
  publishJobEvent(
    managed,
    { event: KOS_SSE_EVENT.LOG, data: { line: formatted } },
    historyLimit,
  );
}

/**
 * Determine initial events for a new SSE subscriber: replay missed delta events
 * when `lastEventId` is still in the ring buffer, or emit a full `snapshot`.
 */
export function resolveInitialSseEvents(
  managed: ManagedJob,
  lastEventId?: number,
): SequencedSseEvent[] {
  const oldestSeq = managed.events[0]?.seq ?? managed.nextSeq;
  const latestSeq = managed.nextSeq - 1;

  if (
    typeof lastEventId === "number" &&
    Number.isInteger(lastEventId) &&
    lastEventId > 0 &&
    lastEventId >= oldestSeq - 1 &&
    lastEventId <= latestSeq
  ) {
    return managed.events.filter((e) => e.seq > lastEventId);
  }

  return [
    {
      seq: latestSeq,
      event: {
        event: KOS_SSE_EVENT.SNAPSHOT,
        data: { job: cloneJob(managed.job) },
      },
    },
  ];
}

/** Evict expired terminal jobs or oldest terminal jobs beyond capacity limits. */
export function pruneManagedJobs(
  store: Map<string, ManagedJob>,
  limits: JobManagerLimits,
  now = Date.now(),
): void {
  for (const [id, managed] of store) {
    if (
      now - managed.job.createdAt > limits.jobTtlMs &&
      isTerminalJobStatus(managed.job.status) &&
      managed.sseClients === 0
    ) {
      store.delete(id);
    }
  }

  while (store.size > limits.maxStoredJobs) {
    const oldest = [...store.values()]
      .filter((m) => isTerminalJobStatus(m.job.status) && m.sseClients === 0)
      .sort((a, b) => a.job.createdAt - b.job.createdAt)[0];
    if (!oldest) break;
    store.delete(oldest.job.id);
  }
}
