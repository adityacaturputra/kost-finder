"use client";

import { useCallback, useEffect, useRef } from "react";
import type { KosItem, KosProviderId, KosReview } from "@kost-finder/shared";
import KosCard from "./KosCard";
import KosDetailPanel from "./KosDetailPanel";

export default function KosResultsLayout({
  visibleItems,
  selected,
  selectedId,
  onSelectId,
  running,
  reviewCache,
  loadingReviews,
  onLoadReviews,
  provider,
  canFallbackToScraper = false,
  onLoadReviewsViaScraper,
}: {
  visibleItems: readonly KosItem[];
  selected: KosItem | null;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  running: boolean;
  reviewCache: Record<string, KosReview[] | null>;
  loadingReviews: boolean;
  onLoadReviews: (item: KosItem) => void;
  provider?: KosProviderId;
  canFallbackToScraper?: boolean;
  onLoadReviewsViaScraper?: (item: KosItem) => void;
}) {
  const detailCardRef = useRef<HTMLDivElement | null>(null);

  const handleSelectItem = useCallback(
    (id: string) => {
      onSelectId(id);
      if (typeof window !== "undefined" && window.innerWidth >= 1024) {
        window.requestAnimationFrame(() => {
          const panel = detailCardRef.current;
          if (!panel) return;
          const rect = panel.getBoundingClientRect();
          const navClearance = 80;
          const isFullyVisible =
            rect.top >= navClearance - 4 && rect.bottom <= window.innerHeight;
          if (!isFullyVisible) {
            document
              .getElementById("kos-detail-panel")
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      }
    },
    [onSelectId],
  );

  // Close mobile detail drawer when pressing Escape
  useEffect(() => {
    if (!selected) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onSelectId(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, onSelectId]);

  return (
    <>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]">
        <ul className="min-w-0 space-y-2.5">
          {visibleItems.map((item) => (
            <KosCard
              key={item.id}
              item={item}
              active={item.id === selectedId}
              onSelect={handleSelectItem}
              streaming={running}
            />
          ))}

          {visibleItems.length === 0 && !running && (
            <li className="rounded-2xl border border-dashed border-black/10 bg-white/60 p-8 text-center text-sm text-[var(--color-custom-dark-blue)]/60">
              Tidak ada kosan yang cocok dengan filter.
            </li>
          )}
        </ul>

        <aside className="hidden scroll-mt-20 lg:block" id="kos-detail-panel">
          <div
            ref={detailCardRef}
            className="sticky top-20 flex max-h-[calc(100vh-6.5rem)] flex-col overflow-hidden rounded-2xl border border-black/5 bg-white shadow-sm"
          >
            {selected ? (
              <KosDetailPanel
                item={selected}
                reviews={reviewCache[selected.id] ?? selected.reviews ?? null}
                loadingReviews={loadingReviews}
                onLoadReviews={() => onLoadReviews(selected)}
                provider={provider}
                canFallbackToScraper={canFallbackToScraper}
                onLoadReviewsViaScraper={
                  onLoadReviewsViaScraper
                    ? () => onLoadReviewsViaScraper(selected)
                    : undefined
                }
              />
            ) : (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-2 p-8 text-center">
                <span className="text-3xl">🏠</span>
                <p className="text-sm font-semibold text-[var(--color-custom-dark-blue)]">
                  Pilih salah satu kosan
                </p>
                <p className="text-xs text-[var(--color-custom-dark-blue)]/60">
                  Detail lengkap, kontak, dan ulasan tampil di sini.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>

      {selected && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup detail"
            onClick={() => onSelectId(null)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="absolute inset-x-0 bottom-0 top-16 flex flex-col overflow-hidden rounded-t-3xl bg-[var(--color-custom-bg)] shadow-2xl">
            <KosDetailPanel
              item={selected}
              reviews={reviewCache[selected.id] ?? selected.reviews ?? null}
              loadingReviews={loadingReviews}
              onLoadReviews={() => onLoadReviews(selected)}
              provider={provider}
              canFallbackToScraper={canFallbackToScraper}
              onLoadReviewsViaScraper={
                onLoadReviewsViaScraper
                  ? () => onLoadReviewsViaScraper(selected)
                  : undefined
              }
              onClose={() => onSelectId(null)}
            />
          </div>
        </div>
      )}
    </>
  );
}
