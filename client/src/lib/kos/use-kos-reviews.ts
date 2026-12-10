"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  KosItem,
  KosProviderId,
  KosProviderRuntime,
  KosReview,
} from "@kost-finder/shared";
import { fetchKosReviews } from "./api";
import { DEMO_REVIEWS } from "./demo";

export function useKosReviews(options: {
  isDemo: boolean;
  provider?: KosProviderId;
  runtime?: KosProviderRuntime;
  onError: (message: string) => void;
}) {
  const { isDemo, provider, runtime, onError } = options;
  const [reviewCache, setReviewCache] = useState<
    Record<string, KosReview[] | null>
  >({});
  const [loadingReviews, setLoadingReviews] = useState(false);
  const activeRequestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      activeRequestRef.current?.abort();
    };
  }, []);

  const resetReviews = useCallback(() => {
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    setReviewCache({});
    setLoadingReviews(false);
  }, []);

  const hydrateReviews = useCallback(
    (savedReviews?: Readonly<Record<string, KosReview[]>>) => {
      activeRequestRef.current?.abort();
      activeRequestRef.current = null;
      setReviewCache(savedReviews ? { ...savedReviews } : {});
      setLoadingReviews(false);
    },
    [],
  );

  const loadReviews = useCallback(
    async (
      item: KosItem,
      override?: { provider?: KosProviderId; runtime?: KosProviderRuntime },
    ) => {
      activeRequestRef.current?.abort();

      if (isDemo) {
        setReviewCache((current) => ({ ...current, [item.id]: DEMO_REVIEWS }));
        setLoadingReviews(false);
        return;
      }

      const controller = new AbortController();
      activeRequestRef.current = controller;
      setLoadingReviews(true);

      try {
        const reviews = await fetchKosReviews(
          {
            url: item.url,
            placeId: item.placeId,
            provider: override?.provider ?? provider,
            runtime: override?.runtime ?? runtime,
          },
          10,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setReviewCache((current) => ({ ...current, [item.id]: reviews }));
      } catch (err) {
        if (controller.signal.aborted) return;
        onError(err instanceof Error ? err.message : "Gagal memuat ulasan");
      } finally {
        if (activeRequestRef.current === controller) {
          activeRequestRef.current = null;
          setLoadingReviews(false);
        }
      }
    },
    [isDemo, onError, provider, runtime],
  );

  return {
    reviewCache,
    loadingReviews,
    loadReviews,
    resetReviews,
    hydrateReviews,
  };
}
