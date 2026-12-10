import type { EventEmitter } from "node:events";
import type {
  KosItem,
  KosJob,
  KosJobStatus,
  KosOrigin,
  KosProgress,
  KosProviderId,
  KosSseEvent,
  KosSseItemMode,
} from "@kost-finder/shared";

/** Internal EventEmitter channel for per-job SSE event delivery. */
export const JOB_EVENT_CHANNEL = {
  SSE: "event",
} as const;

export interface SequencedSseEvent {
  seq: number;
  event: KosSseEvent;
}

export interface JobRunContext {
  signal: AbortSignal;
  setStatus: (status: KosJobStatus, progress: KosProgress) => void;
  setProgress: (progress: KosProgress) => void;
  upsertItem: (item: KosItem, mode?: KosSseItemMode) => void;
  pushLog: (line: string) => void;
}

export type JobRunner = (job: KosJob, ctx: JobRunContext) => Promise<void>;

export interface CreateJobInput {
  origin: KosOrigin;
  maxDistance: number;
  queries: readonly string[];
  provider?: KosProviderId;
  wideSearch?: boolean;
}

export interface SubscribeResult {
  initialEvents: SequencedSseEvent[];
  isTerminal: boolean;
  unsubscribe: () => void;
}

export interface ManagedJob {
  job: KosJob;
  abortController: AbortController;
  emitter: EventEmitter;
  events: SequencedSseEvent[];
  nextSeq: number;
  sseClients: number;
}
