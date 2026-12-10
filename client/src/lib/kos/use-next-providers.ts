"use client";

import { useEffect, useState } from "react";
import {
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  NEXT_KOS_API_PATHS,
  type KosProviderDescriptor,
  type KosProvidersInfo,
} from "@kost-finder/shared";

/**
 * Merge local Next.js Route Handler provider availability with Express server `/health`
 * availability. Next.js API takes priority for Google Maps API (zero Chromium / zero cold start).
 */
export function mergeProvidersInfo(
  nextGmaps: KosProviderDescriptor | null,
  serverProviders?: KosProvidersInfo,
): KosProvidersInfo | undefined {
  if (!nextGmaps && !serverProviders) return undefined;

  const serverGmaps = serverProviders?.providers[KOS_PROVIDER.GMAPS_API];
  const gmapsDescriptor: KosProviderDescriptor = nextGmaps?.available
    ? {
        id: KOS_PROVIDER.GMAPS_API,
        available: true,
        runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
      }
    : serverGmaps?.available
      ? {
          id: KOS_PROVIDER.GMAPS_API,
          available: true,
          runtime: KOS_PROVIDER_RUNTIME.SERVER,
        }
      : {
          id: KOS_PROVIDER.GMAPS_API,
          available: false,
          runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
          reason:
            nextGmaps?.reason ??
            serverGmaps?.reason ??
            "GMAPS_API_KEY belum diisi di client/.env.local atau server/.env.",
        };

  const scraperDescriptor: KosProviderDescriptor = {
    id: KOS_PROVIDER.SCRAPER,
    available: serverProviders?.providers[KOS_PROVIDER.SCRAPER]?.available ?? true,
    runtime: KOS_PROVIDER_RUNTIME.SERVER,
  };

  const defaultProvider = gmapsDescriptor.available
    ? nextGmaps?.available
      ? KOS_PROVIDER.GMAPS_API
      : (serverProviders?.defaultProvider ?? KOS_PROVIDER.GMAPS_API)
    : KOS_PROVIDER.SCRAPER;

  return {
    defaultProvider,
    providers: {
      [KOS_PROVIDER.GMAPS_API]: gmapsDescriptor,
      [KOS_PROVIDER.SCRAPER]: scraperDescriptor,
    },
  };
}

/** Check local Next.js `/api/kos/providers` immediately on mount (independent of Express server). */
export function useNextProviders(options: { enabled: boolean }) {
  const { enabled } = options;
  const [nextGmaps, setNextGmaps] = useState<KosProviderDescriptor | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const res = await fetch(NEXT_KOS_API_PATHS.PROVIDERS, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          provider?: KosProviderDescriptor;
        } | null;
        if (!controller.signal.aborted && data?.provider) {
          setNextGmaps(data.provider);
        }
      } catch {
        // Ignore abort or transient local fetch errors.
      }
    })();

    return () => controller.abort();
  }, [enabled]);

  return nextGmaps;
}
