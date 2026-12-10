import { KOS_JOB_STATUS, type KosItem, type KosJob } from "./types.js";
import {
  KOS_SSE_EVENT,
  MAX_JOB_LOG_LINES,
  type KosSseEvent,
} from "./sse-contracts.js";

/**
 * Merge a single kos item into the list immutably (used on the client)
 * while maintaining ascending distance order.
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
 * Apply an incremental SSE event to client-side KosJob state without
 * replacing the entire items list on every update.
 */
export function applyKosSseEvent(
  current: KosJob | null,
  sseEvent: KosSseEvent,
): KosJob | null {
  if (sseEvent.event === KOS_SSE_EVENT.SNAPSHOT) {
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
    case KOS_SSE_EVENT.STATUS:
      return {
        ...current,
        status: sseEvent.data.status,
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt ?? current.finishedAt,
      };
    case KOS_SSE_EVENT.PROGRESS:
      return {
        ...current,
        progress: sseEvent.data.progress,
      };
    case KOS_SSE_EVENT.ITEM:
      return {
        ...current,
        items: upsertKosItemImmutable(current.items, sseEvent.data.item),
      };
    case KOS_SSE_EVENT.LOG: {
      const nextLog = [...current.log, sseEvent.data.line];
      if (nextLog.length > MAX_JOB_LOG_LINES) {
        nextLog.splice(0, nextLog.length - MAX_JOB_LOG_LINES);
      }
      return {
        ...current,
        log: nextLog,
      };
    }
    case KOS_SSE_EVENT.DONE:
      return {
        ...current,
        status: KOS_JOB_STATUS.DONE,
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt,
      };
    case KOS_SSE_EVENT.JOB_ERROR:
      return {
        ...current,
        status: KOS_JOB_STATUS.ERROR,
        error: sseEvent.data.error,
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt,
      };
    case KOS_SSE_EVENT.CANCELLED:
      return {
        ...current,
        status: KOS_JOB_STATUS.CANCELLED,
        progress: sseEvent.data.progress,
        finishedAt: sseEvent.data.finishedAt,
      };
  }
}
