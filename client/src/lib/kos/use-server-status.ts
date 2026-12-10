"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { KOS_API_PATHS } from "@kost-finder/shared";
import { buildBackendApiUrl } from "@/lib/backend-url";
import {
  SERVER_STATUS,
  isWakeableHttpStatus,
  parseHealthPayload,
  type ServerHealthInfo,
  type ServerStatus,
} from "./server-status";

export {
  SERVER_STATUS,
  isWakeableHttpStatus,
  parseHealthPayload,
  type ServerHealthInfo,
  type ServerStatus,
};

export interface UseServerStatusOptions {
  /** Disable polling in static demo mode. */
  enabled?: boolean;
  /** Pause periodic checks while an SSE stream is active. */
  paused?: boolean;
  /** Maximum retries while waking the server from sleep (cold start). */
  maxWakeAttempts?: number;
  /** Delay between wake-up attempts in ms. */
  wakeIntervalMs?: number;
  /** Re-check interval while the server is online in ms. */
  pollIntervalMs?: number;
  /** Timeout per `/health` request in ms. */
  requestTimeoutMs?: number;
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

  const [status, setStatus] = useState<ServerStatus>(SERVER_STATUS.CHECKING);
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
        const response = await fetch(buildBackendApiUrl(KOS_API_PATHS.HEALTH), {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (!response.ok) return null;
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
        if (isManualWake) {
          setStatus(SERVER_STATUS.WAKING);
          setAttempt(1);
        } else if (statusRef.current !== SERVER_STATUS.ONLINE) {
          setStatus(SERVER_STATUS.CHECKING);
          setAttempt(0);
        }
      }

      const result = await probeOnce(loopAbort.signal);
      if (cancelled) return;

      if (result) {
        setHealth(result);
        setStatus(SERVER_STATUS.ONLINE);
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
        setStatus(SERVER_STATUS.WAKING);
        setAttempt(nextAttempt);
        clearTimer();
        timer = setTimeout(() => {
          void runCheck(nextAttempt, true);
        }, wakeIntervalMs);
        return;
      }

      setHealth(null);
      setStatus(SERVER_STATUS.OFFLINE);
      setAttempt(0);
    };

    void runCheck(0, wakeCycle > 0);

    const handleVisibilityChange = () => {
      if (
        !cancelled &&
        !paused &&
        document.visibilityState === "visible" &&
        statusRef.current === SERVER_STATUS.ONLINE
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
    setStatus(SERVER_STATUS.ONLINE);
    setAttempt(0);
  }, []);

  const markWaking = useCallback(() => {
    if (statusRef.current !== SERVER_STATUS.WAKING) {
      setWakeCycle((count) => count + 1);
    }
  }, []);

  return { status, attempt, health, wakeUp, markOnline, markWaking };
}
