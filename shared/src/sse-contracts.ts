import type {
  KOS_JOB_STATUS,
  KosItem,
  KosJob,
  KosJobStatus,
  KosProgress,
} from "./types.js";

export const MAX_JOB_LOG_LINES = 200;

/** Single Source of Truth for SSE event names between server and client. */
export const KOS_SSE_EVENT = {
  SNAPSHOT: "snapshot",
  STATUS: "status",
  PROGRESS: "progress",
  ITEM: "item",
  LOG: "log",
  DONE: "done",
  JOB_ERROR: "job_error",
  CANCELLED: "cancelled",
} as const;

export type KosSseEventName = (typeof KOS_SSE_EVENT)[keyof typeof KOS_SSE_EVENT];

/** Item update mode used in the SSE `item` event payload. */
export const KOS_SSE_ITEM_MODE = {
  FOUND: "found",
  UPDATED: "updated",
} as const;

export type KosSseItemMode = (typeof KOS_SSE_ITEM_MODE)[keyof typeof KOS_SSE_ITEM_MODE];

export interface KosSseSnapshotPayload {
  job: KosJob;
}

export interface KosSseStatusPayload {
  status: KosJobStatus;
  progress: KosProgress;
  finishedAt?: number | null;
}

export interface KosSseProgressPayload {
  progress: KosProgress;
}

export interface KosSseItemPayload {
  item: KosItem;
  mode: KosSseItemMode;
  total: number;
}

export interface KosSseLogPayload {
  line: string;
}

export interface KosSseDonePayload {
  status: typeof KOS_JOB_STATUS.DONE;
  progress: KosProgress;
  total: number;
  finishedAt: number;
}

export interface KosSseErrorPayload {
  status: typeof KOS_JOB_STATUS.ERROR;
  error: string;
  progress: KosProgress;
  finishedAt: number;
}

export interface KosSseCancelledPayload {
  status: typeof KOS_JOB_STATUS.CANCELLED;
  progress: KosProgress;
  finishedAt: number;
}

export type KosSseEvent =
  | { event: typeof KOS_SSE_EVENT.SNAPSHOT; data: KosSseSnapshotPayload }
  | { event: typeof KOS_SSE_EVENT.STATUS; data: KosSseStatusPayload }
  | { event: typeof KOS_SSE_EVENT.PROGRESS; data: KosSseProgressPayload }
  | { event: typeof KOS_SSE_EVENT.ITEM; data: KosSseItemPayload }
  | { event: typeof KOS_SSE_EVENT.LOG; data: KosSseLogPayload }
  | { event: typeof KOS_SSE_EVENT.DONE; data: KosSseDonePayload }
  | { event: typeof KOS_SSE_EVENT.JOB_ERROR; data: KosSseErrorPayload }
  | { event: typeof KOS_SSE_EVENT.CANCELLED; data: KosSseCancelledPayload };
