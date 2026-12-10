import type { Request, Response } from "express";
import { KOS_SSE_EVENT, type KosSseEventName } from "@kost-finder/shared";
import {
  SseLimitError,
  type JobManager,
  type SequencedSseEvent,
} from "./jobs.js";
import { HTTP_ERROR_MESSAGES, sendJsonError } from "./http.js";

export const SSE_CONFIG = {
  RETRY_MS: 3000,
  HEARTBEAT_COMMENT: ": heartbeat\n\n",
  DEFAULT_HEARTBEAT_MS: 15_000,
} as const;

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

/** Returns true for SSE events that mark the end of a stream lifecycle. */
export function isTerminalSseEvent(eventName: KosSseEventName): boolean {
  return (
    eventName === KOS_SSE_EVENT.DONE ||
    eventName === KOS_SSE_EVENT.JOB_ERROR ||
    eventName === KOS_SSE_EVENT.CANCELLED
  );
}

/** Parse the standard `Last-Event-ID` header into a positive integer (or `undefined`). */
export function parseLastEventId(rawHeader: string | undefined): number | undefined {
  if (!rawHeader) return undefined;
  const trimmed = rawHeader.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
}

function safeWrite(res: Response, chunk: string): boolean {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(chunk);
    return true;
  } catch {
    return false;
  }
}

export function writeSseEvent(res: Response, sequenced: SequencedSseEvent): boolean {
  return safeWrite(
    res,
    `id: ${sequenced.seq}\nevent: ${sequenced.event.event}\ndata: ${JSON.stringify(sequenced.event.data)}\n\n`,
  );
}

/** Bind an Express response to a `JobManager` SSE stream with heartbeats and idempotent cleanup. */
export function streamJobSse(
  req: Request,
  res: Response,
  options: {
    jobId: string;
    jobManager: JobManager;
    heartbeatIntervalMs: number;
  },
): void {
  const { jobId, jobManager, heartbeatIntervalMs } = options;
  const lastEventId = parseLastEventId(req.header("last-event-id"));

  let cleanedUp = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribe = () => {};

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    unsubscribe();
  };

  const listener = (sequenced: SequencedSseEvent) => {
    if (cleanedUp || !writeSseEvent(res, sequenced)) {
      cleanup();
      return;
    }
    if (isTerminalSseEvent(sequenced.event.event)) {
      cleanup();
      if (!res.writableEnded) res.end();
    }
  };

  let subscription;
  try {
    subscription = jobManager.subscribe(jobId, listener, lastEventId);
  } catch (error) {
    if (error instanceof SseLimitError) {
      sendJsonError(res, error.statusCode, error.message);
      return;
    }
    throw error;
  }

  if (!subscription) {
    sendJsonError(res, 404, HTTP_ERROR_MESSAGES.JOB_NOT_FOUND);
    return;
  }

  unsubscribe = subscription.unsubscribe;

  res.status(200);
  for (const [header, value] of Object.entries(SSE_HEADERS)) {
    res.setHeader(header, value);
  }
  res.flushHeaders?.();
  safeWrite(res, `retry: ${SSE_CONFIG.RETRY_MS}\n\n`);

  for (const initial of subscription.initialEvents) {
    writeSseEvent(res, initial);
  }

  if (subscription.isTerminal) {
    cleanup();
    if (!res.writableEnded) res.end();
    return;
  }

  heartbeatTimer = setInterval(() => {
    if (cleanedUp || !safeWrite(res, SSE_CONFIG.HEARTBEAT_COMMENT)) {
      cleanup();
    }
  }, heartbeatIntervalMs);
  heartbeatTimer.unref?.();

  req.on("aborted", cleanup);
  req.on("close", cleanup);
  res.on("close", cleanup);
  res.on("error", cleanup);
}
