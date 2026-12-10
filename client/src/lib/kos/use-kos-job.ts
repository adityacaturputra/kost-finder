"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  KOS_API_PATHS,
  KOS_JOB_STATUS,
  KOS_PROVIDER_RUNTIME,
  KOS_SSE_EVENT,
  applyKosSseEvent,
  isTerminalJobStatus,
  type KosJob,
  type KosOrigin,
  type KosProviderId,
  type KosProviderRuntime,
  type KosSseCancelledPayload,
  type KosSseDonePayload,
  type KosSseErrorPayload,
  type KosSseItemPayload,
  type KosSseLogPayload,
  type KosSseProgressPayload,
  type KosSseSnapshotPayload,
  type KosSseStatusPayload,
} from "@kost-finder/shared";
import { buildBackendApiUrl } from "@/lib/backend-url";
import {
  ServerWakingError,
  cancelKosJob,
  createKosJob,
  fetchKosJob,
} from "./api";
import { MAX_SSE_RETRIES, SERVER_WAKE_MESSAGES } from "./constants";
import { streamNextKosSearch } from "./sse-stream";

/** Client-side SSE connection state. */
export const STREAM_STATE = {
  IDLE: "idle",
  CONNECTING: "connecting",
  CONNECTED: "connected",
  RECONNECTING: "reconnecting",
  CLOSED: "closed",
} as const;

export type StreamConnectionState =
  (typeof STREAM_STATE)[keyof typeof STREAM_STATE];

function parseJsonPayload<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function applyDisconnectError(current: KosJob | null, message: string): KosJob | null {
  if (!current || isTerminalJobStatus(current.status)) {
    return current;
  }
  return {
    ...current,
    status: KOS_JOB_STATUS.ERROR,
    error: message,
    finishedAt: Date.now(),
    progress: {
      ...current.progress,
      phase: KOS_JOB_STATUS.ERROR,
      message:
        current.items.length > 0
          ? "Koneksi terputus (hasil parsial tetap tersimpan di bawah)"
          : "Koneksi ke server terputus",
    },
  };
}

export function useKosJob(options: {
  initialJob: KosJob | null;
  markOnline: () => void;
  markWaking: () => void;
  onJobReset?: () => void;
}) {
  const { initialJob, markOnline, markWaking, onJobReset } = options;
  const [job, setJob] = useState<KosJob | null>(initialJob);
  const [streamJobId, setStreamJobId] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<StreamConnectionState>(
    STREAM_STATE.IDLE,
  );
  const [running, setRunning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const nextStreamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      nextStreamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!streamJobId) return;

    const es = new EventSource(
      buildBackendApiUrl(KOS_API_PATHS.jobStream(streamJobId)),
    );
    eventSourceRef.current = es;
    const fallbackAbort = new AbortController();
    let closed = false;
    let retryCount = 0;

    const closeStream = (nextState: StreamConnectionState = STREAM_STATE.CLOSED) => {
      if (closed) return;
      closed = true;
      es.close();
      if (eventSourceRef.current === es) eventSourceRef.current = null;
      setStreamState(nextState);
    };

    const finishStream = () => {
      closeStream(STREAM_STATE.CLOSED);
      setRunning(false);
      setCancelling(false);
      setStreamJobId(null);
    };

    const markStreamDisconnected = (message: string) => {
      setError(message);
      markWaking();
      setJob((current) => applyDisconnectError(current, message));
    };

    es.onopen = () => {
      if (closed) return;
      retryCount = 0;
      setStreamState(STREAM_STATE.CONNECTED);
    };

    es.addEventListener(KOS_SSE_EVENT.SNAPSHOT, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseSnapshotPayload>((event as MessageEvent).data);
      if (!data?.job) return;
      setJob((current) =>
        applyKosSseEvent(current, { event: KOS_SSE_EVENT.SNAPSHOT, data }),
      );
      if (isTerminalJobStatus(data.job.status)) {
        if (data.job.status === KOS_JOB_STATUS.ERROR && data.job.error) {
          setError(data.job.error);
        }
        finishStream();
      }
    });

    es.addEventListener(KOS_SSE_EVENT.STATUS, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseStatusPayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) =>
          applyKosSseEvent(current, { event: KOS_SSE_EVENT.STATUS, data }),
        );
      }
    });

    es.addEventListener(KOS_SSE_EVENT.PROGRESS, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseProgressPayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) =>
          applyKosSseEvent(current, { event: KOS_SSE_EVENT.PROGRESS, data }),
        );
      }
    });

    es.addEventListener(KOS_SSE_EVENT.ITEM, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseItemPayload>((event as MessageEvent).data);
      if (data?.item) {
        setJob((current) =>
          applyKosSseEvent(current, { event: KOS_SSE_EVENT.ITEM, data }),
        );
      }
    });

    es.addEventListener(KOS_SSE_EVENT.LOG, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseLogPayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) =>
          applyKosSseEvent(current, { event: KOS_SSE_EVENT.LOG, data }),
        );
      }
    });

    es.addEventListener(KOS_SSE_EVENT.DONE, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseDonePayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) =>
          applyKosSseEvent(current, { event: KOS_SSE_EVENT.DONE, data }),
        );
      }
      finishStream();
    });

    es.addEventListener(KOS_SSE_EVENT.JOB_ERROR, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseErrorPayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) =>
          applyKosSseEvent(current, { event: KOS_SSE_EVENT.JOB_ERROR, data }),
        );
        setError(data.error);
      }
      finishStream();
    });

    es.addEventListener(KOS_SSE_EVENT.CANCELLED, (event) => {
      if (closed) return;
      const data = parseJsonPayload<KosSseCancelledPayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) =>
          applyKosSseEvent(current, { event: KOS_SSE_EVENT.CANCELLED, data }),
        );
      }
      finishStream();
    });

    es.onerror = () => {
      if (closed) return;
      retryCount += 1;
      if (es.readyState === EventSource.CLOSED || retryCount > MAX_SSE_RETRIES) {
        closeStream(STREAM_STATE.CLOSED);
        void (async () => {
          try {
            const result = await fetchKosJob(streamJobId, fallbackAbort.signal);
            if (fallbackAbort.signal.aborted) return;
            if (result.job) {
              setJob(result.job);
              if (result.job.status === KOS_JOB_STATUS.ERROR && result.job.error) {
                setError(result.job.error);
              }
            } else {
              markStreamDisconnected(
                result.error ?? SERVER_WAKE_MESSAGES.STREAM_DISCONNECTED,
              );
            }
          } catch {
            if (!fallbackAbort.signal.aborted) {
              markStreamDisconnected(SERVER_WAKE_MESSAGES.STREAM_DISCONNECTED);
            }
          } finally {
            if (!fallbackAbort.signal.aborted) {
              setRunning(false);
              setCancelling(false);
              setStreamJobId(null);
            }
          }
        })();
        return;
      }
      setStreamState(STREAM_STATE.RECONNECTING);
    };

    return () => {
      fallbackAbort.abort();
      closeStream(STREAM_STATE.CLOSED);
    };
  }, [streamJobId, markWaking]);

  const startSearch = useCallback(
    async (
      origin: KosOrigin | null,
      radius: number,
      queries: readonly string[],
      provider?: KosProviderId,
      runtime?: KosProviderRuntime,
      wideSearch = false,
    ) => {
      if (!origin) return;
      nextStreamAbortRef.current?.abort();
      nextStreamAbortRef.current = null;
      setError(null);
      setRunning(true);
      setCancelling(false);
      onJobReset?.();
      setStreamJobId(null);
      setStreamState(STREAM_STATE.CONNECTING);
      setJob(null);

      // Strategy 1: Next.js Route Handler SSE stream (Google Maps API, zero Chromium needed).
      if (runtime === KOS_PROVIDER_RUNTIME.NEXTJS) {
        const controller = new AbortController();
        nextStreamAbortRef.current = controller;

        try {
          await streamNextKosSearch(
            { origin, maxDistance: radius, queries, wideSearch },
            {
              onOpen: () => setStreamState(STREAM_STATE.CONNECTED),
              onEvent: (event) => {
                setJob((current) => applyKosSseEvent(current, event));
                if (event.event === KOS_SSE_EVENT.JOB_ERROR) {
                  setError(event.data.error);
                }
              },
            },
            controller.signal,
          );
        } catch (err) {
          if (!controller.signal.aborted) {
            const message =
              err instanceof Error ? err.message : "Gagal mencari via Google Maps API";
            setError(message);
            setJob((current) => applyDisconnectError(current, message));
          }
        } finally {
          if (nextStreamAbortRef.current === controller) {
            nextStreamAbortRef.current = null;
            setStreamState(STREAM_STATE.CLOSED);
            setRunning(false);
            setCancelling(false);
          }
        }
        return;
      }

      // Strategy 2: Express backend Job Queue + EventSource SSE (Puppeteer scraper / server API).
      try {
        const created = await createKosJob({
          origin,
          maxDistance: radius,
          queries,
          provider,
          wideSearch,
        });
        markOnline();
        setJob(created);
        setStreamJobId(created.id);
      } catch (err) {
        if (err instanceof ServerWakingError) markWaking();
        setError(err instanceof Error ? err.message : "Gagal memulai pencarian");
        setStreamState(STREAM_STATE.IDLE);
        setRunning(false);
      }
    },
    [markOnline, markWaking, onJobReset],
  );

  const cancelSearch = useCallback(async () => {
    if (nextStreamAbortRef.current) {
      setCancelling(true);
      nextStreamAbortRef.current.abort();
      nextStreamAbortRef.current = null;
      const finishedAt = Date.now();
      setJob((current) =>
        current
          ? applyKosSseEvent(current, {
              event: KOS_SSE_EVENT.CANCELLED,
              data: {
                status: KOS_JOB_STATUS.CANCELLED,
                progress: {
                  ...current.progress,
                  phase: KOS_JOB_STATUS.CANCELLED,
                  message: "Pencarian dibatalkan",
                },
                finishedAt,
              },
            })
          : current,
      );
      setStreamState(STREAM_STATE.CLOSED);
      setRunning(false);
      setCancelling(false);
      return;
    }

    if (!job || isTerminalJobStatus(job.status)) return;
    setCancelling(true);
    try {
      await cancelKosJob(job.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membatalkan pencarian");
      setCancelling(false);
    }
  }, [job]);

  const loadJob = useCallback((savedJob: KosJob) => {
    nextStreamAbortRef.current?.abort();
    nextStreamAbortRef.current = null;
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    setStreamJobId(null);
    setStreamState(STREAM_STATE.IDLE);
    setRunning(false);
    setCancelling(false);
    setError(null);
    setJob(savedJob);
  }, []);

  return {
    job,
    streamState,
    running,
    cancelling,
    error,
    setError,
    startSearch,
    cancelSearch,
    loadJob,
  };
}
