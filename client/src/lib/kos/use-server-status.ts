"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { buildBackendApiUrl } from "@/lib/backend-url";

export type ServerStatus = "checking" | "waking" | "online" | "offline";

export interface ServerHealthInfo {
  status: string;
  service?: string;
  activeJobs?: number;
  queuedJobs?: number;
  latencyMs?: number;
}

export interface UseServerStatusOptions {
  /** Nonaktifkan polling pada mode demo statis. */
  enabled?: boolean;
  /** Jeda periodic check saat koneksi SSE sedang aktif. */
  paused?: boolean;
  /** Batas percobaan saat menyalakan server dari sleep (cold start). */
  maxWakeAttempts?: number;
  /** Jeda antar percobaan saat waking (ms). */
  wakeIntervalMs?: number;
  /** Interval cek ulang saat server sudah aktif (ms). */
  pollIntervalMs?: number;
  /** Timeout per request /health (ms). */
  requestTimeoutMs?: number;
}

export function isWakeableHttpStatus(statusCode: number): boolean {
  return statusCode === 502 || statusCode === 503 || statusCode === 504;
}

export function parseHealthPayload(
  statusCode: number,
  body: unknown,
  latencyMs: number,
): ServerHealthInfo | null {
  if (statusCode < 200 || statusCode >= 300 || !body || typeof body !== "object") {
    return null;
  }
  const record = body as Record<string, unknown>;
  if (record.status !== "ok") {
    return null;
  }
  return {
    status: "ok",
    service: typeof record.service === "string" ? record.service : undefined,
    activeJobs:
      typeof record.activeJobs === "number" ? record.activeJobs : undefined,
    queuedJobs:
      typeof record.queuedJobs === "number" ? record.queuedJobs : undefined,
    latencyMs,
  };
}

export function useServerStatus(options: UseServerStatusOptions = {}) {
  const {
    enabled = true,
    paused = false,
    maxWakeAttempts = 20,
    wakeIntervalMs = 3_000,
    pollIntervalMs = 45_000,
    requestTimeoutMs = 8_000,
  } = options;

  const [status, setStatus] = useState<ServerStatus>("checking");
  const [attempt, setAttempt] = useState(0);
  const [health, setHealth] = useState<ServerHealthInfo | null>(null);
  const [wakeCycle, setWakeCycle] = useState(0);

  const statusRef = useRef<ServerStatus>(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const probeOnce = useCallback(
    async (externalSignal: AbortSignal): Promise<ServerHealthInfo | null> => {
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      const timeoutId = setTimeout(() => controller.abort(), requestTimeoutMs);

      const startedAt = Date.now();
      try {
        const response = await fetch(buildBackendApiUrl("/health"), {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (!response.ok) {
          return null;
        }
        const data = await response.json().catch(() => null);
        return parseHealthPayload(response.status, data, latencyMs);
      } catch {
        return null;
      } finally {
        clearTimeout(timeoutId);
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
    [requestTimeoutMs],
  );

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loopAbort = new AbortController();

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const runCheck = async (currentAttempt: number, isManualWake: boolean) => {
      if (cancelled) return;

      if (currentAttempt === 0) {
        setStatus(isManualWake ? "waking" : "checking");
        setAttempt(isManualWake ? 1 : 0);
      }

      const result = await probeOnce(loopAbort.signal);
      if (cancelled) return;

      if (result) {
        setHealth(result);
        setStatus("online");
        setAttempt(0);

        if (!paused) {
          clearTimer();
          timer = setTimeout(() => {
            if (
              !cancelled &&
              !paused &&
              (typeof document === "undefined" ||
                document.visibilityState === "visible")
            ) {
              void runCheck(0, false);
            }
          }, pollIntervalMs);
        }
        return;
      }

      const nextAttempt = currentAttempt + 1;
      if (nextAttempt <= maxWakeAttempts) {
        setHealth(null);
        setStatus("waking");
        setAttempt(nextAttempt);
        clearTimer();
        timer = setTimeout(() => {
          void runCheck(nextAttempt, true);
        }, wakeIntervalMs);
        return;
      }

      setHealth(null);
      setStatus("offline");
      setAttempt(0);
    };

    const isManualWake = wakeCycle > 0;
    void runCheck(0, isManualWake);

    const handleVisibilityChange = () => {
      if (
        !cancelled &&
        !paused &&
        document.visibilityState === "visible" &&
        statusRef.current === "online"
      ) {
        clearTimer();
        void runCheck(0, false);
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      cancelled = true;
      clearTimer();
      loopAbort.abort();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [
    enabled,
    paused,
    wakeCycle,
    maxWakeAttempts,
    wakeIntervalMs,
    pollIntervalMs,
    probeOnce,
  ]);

  const wakeUp = useCallback(() => {
    setWakeCycle((count) => count + 1);
  }, []);

  const markOnline = useCallback(() => {
    setStatus("online");
    setAttempt(0);
  }, []);

  const markWaking = useCallback(() => {
    if (statusRef.current !== "waking") {
      setWakeCycle((count) => count + 1);
    }
  }, []);

  return {
    status,
    attempt,
    health,
    wakeUp,
    markOnline,
    markWaking,
  };
}
