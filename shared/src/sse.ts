import type { KosItem, KosJob, KosJobStatus, KosProgress } from "./types.js";

export const MAX_JOB_LOG_LINES = 200;

export type KosSseEventName =
  | "snapshot"
  | "status"
  | "progress"
  | "item"
  | "log"
  | "done"
  | "job_error"
  | "cancelled";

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
  mode: "found" | "updated";
  total: number;
}

export interface KosSseLogPayload {
  line: string;
}

export interface KosSseDonePayload {
  status: "done";
  progress: KosProgress;
  total: number;
  finishedAt: number;
}

export interface KosSseErrorPayload {
  status: "error";
  error: string;
  progress: KosProgress;
  finishedAt: number;
}

export interface KosSseCancelledPayload {
  status: "cancelled";
  progress: KosProgress;
  finishedAt: number;
}

export type KosSseEvent =
  | { event: "snapshot"; data: KosSseSnapshotPayload }
  | { event: "status"; data: KosSseStatusPayload }
  | { event: "progress"; data: KosSseProgressPayload }
  | { event: "item"; data: KosSseItemPayload }
  | { event: "log"; data: KosSseLogPayload }
  | { event: "done"; data: KosSseDonePayload }
  | { event: "job_error"; data: KosSseErrorPayload }
  | { event: "cancelled"; data: KosSseCancelledPayload };

/**
 * Gabungkan satu item kosan ke daftar secara immutable (dipakai client)
 * dengan menjaga urutan berdasarkan jarak terdekat.
 */
export function upsertKosItemImmutable(
  items: readonly KosItem[],
  incoming: KosItem,
): KosItem[] {
  const index = items.findIndex((existing) => existing.id === incoming.id);
  if (index >= 0) {
    const merged: KosItem = { ...items[index], ...incoming };
    const next = items.slice();
    next[index] = merged;
    if (merged.distance !== items[index].distance) {
      next.sort((a, b) => a.distance - b.distance);
    }
    return next;
  }

  const next = [...items, incoming];
  next.sort((a, b) => a.distance - b.distance);
  return next;
}

/**
 * Terapkan event SSE inkremental ke state KosJob di client tanpa mengganti
 * seluruh daftar item setiap kali ada pembaruan.
 */
export function applyKosSseEvent(
  current: KosJob | null,
  sseEvent: KosSseEvent,
): KosJob | null {
  if (sseEvent.event === "snapshot") {
    return {
      ...sseEvent.data.job,
      items: [...sseEvent.data.job.items].sort((a, b) => a.distance - b.distance),
      log: [...sseEvent.data.job.log],
    };
  }

  if (!current) {
    return current;
  }

  switch (sseEvent.event) {
    case "status":
      return {
        ...current,
        status: sseEvent.data.status,
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt ?? current.finishedAt,
      };
    case "progress":
      return {
        ...current,
        progress: sseEvent.data.progress,
      };
    case "item":
      return {
        ...current,
        items: upsertKosItemImmutable(current.items, sseEvent.data.item),
      };
    case "log": {
      const nextLog = [...current.log, sseEvent.data.line];
      if (nextLog.length > MAX_JOB_LOG_LINES) {
        nextLog.splice(0, nextLog.length - MAX_JOB_LOG_LINES);
      }
      return {
        ...current,
        log: nextLog,
      };
    }
    case "done":
      return {
        ...current,
        status: "done",
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt,
      };
    case "job_error":
      return {
        ...current,
        status: "error",
        error: sseEvent.data.error,
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt,
      };
    case "cancelled":
      return {
        ...current,
        status: "cancelled",
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt,
      };
  }
}
