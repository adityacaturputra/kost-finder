"use client";

import { KOS_PROVIDER, type KosProviderId, type KosReview } from "@kost-finder/shared";
import { clampStarCount } from "@/lib/kos/format";

/** Returns true when Google Maps API reports reviews exist but omits review text (e.g. Maps Demo Key). */
export function isGmapsReviewOmitted(
  provider: KosProviderId | undefined,
  reviewCount: number | null,
  reviews: readonly KosReview[] | null,
): boolean {
  return (
    provider === KOS_PROVIDER.GMAPS_API &&
    typeof reviewCount === "number" &&
    reviewCount > 0 &&
    Array.isArray(reviews) &&
    reviews.length === 0
  );
}

export default function KosReviewsSection({
  reviewCount,
  reviews,
  loadingReviews,
  onLoadReviews,
  provider,
  canFallbackToScraper = false,
  onLoadReviewsViaScraper,
}: {
  reviewCount: number | null;
  reviews: KosReview[] | null;
  loadingReviews: boolean;
  onLoadReviews: () => void;
  provider?: KosProviderId;
  canFallbackToScraper?: boolean;
  onLoadReviewsViaScraper?: () => void;
}) {
  const omittedByGmapsApi = isGmapsReviewOmitted(provider, reviewCount, reviews);
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--color-custom-dark-blue)]">
          Ulasan Google Maps
          {typeof reviewCount === "number" && reviewCount > 0
            ? ` (${reviewCount})`
            : ""}
        </h3>
        <button
          type="button"
          onClick={onLoadReviews}
          disabled={loadingReviews}
          className="shrink-0 rounded-lg border border-black/10 px-2.5 py-1.5 text-[11px] font-bold text-[var(--color-custom-dark-blue)] transition hover:bg-black/5 disabled:opacity-50"
        >
          {loadingReviews ? "Memuat…" : reviews ? "Muat ulang" : "Muat ulasan"}
        </button>
      </div>

      {loadingReviews && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="animate-pulse rounded-xl bg-black/5 p-3">
              <div className="h-3 w-24 rounded bg-black/10" />
              <div className="mt-2 h-3 w-full rounded bg-black/10" />
              <div className="mt-1 h-3 w-2/3 rounded bg-black/10" />
            </div>
          ))}
        </div>
      )}

      {!loadingReviews && reviews && reviews.length === 0 && (
        <div className="space-y-2.5 rounded-xl bg-black/5 p-4 text-xs leading-relaxed text-[var(--color-custom-dark-blue)]/75">
          <p>
            {omittedByGmapsApi
              ? "Google Maps API tidak mengembalikan teks ulasan (Maps Demo Key tidak menyertakan ulasan teks, atau ulasan hanya berupa rating bintang)."
              : "Belum ada ulasan teks untuk kosan ini."}
          </p>
          {omittedByGmapsApi && canFallbackToScraper && onLoadReviewsViaScraper && (
            <button
              type="button"
              onClick={onLoadReviewsViaScraper}
              className="inline-flex items-center rounded-lg border border-[var(--color-custom-blue)]/40 bg-white px-3 py-1.5 text-[11px] font-bold text-[var(--color-custom-dark-blue)] transition hover:bg-[var(--color-custom-blue)]/10"
            >
              Ambil ulasan via Scraper
            </button>
          )}
        </div>
      )}

      {!loadingReviews && reviews && reviews.length > 0 && (
        <ul className="space-y-3">
          {reviews.map((review, index) => {
            const stars = review.rating ? clampStarCount(review.rating) : 0;
            return (
              <li
                key={`${review.author}-${index}`}
                className="rounded-xl border border-black/5 bg-white p-3 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-custom-blue)]/15 text-[11px] font-bold text-[var(--color-custom-blue)]">
                      {(review.author ?? "?").slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--color-custom-dark-blue)]">
                        {review.author ?? "Anonim"}
                      </p>
                      <p className="truncate text-[10px] text-[var(--color-custom-dark-blue)]/50">
                        {[review.meta, review.date].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                  {stars > 0 && (
                    <span className="shrink-0 text-[11px] font-bold text-[#f0a500]">
                      {"★".repeat(stars)}
                      <span className="text-black/15">{"★".repeat(5 - stars)}</span>
                    </span>
                  )}
                </div>
                {review.text && (
                  <p className="mt-2 break-words text-[13px] leading-relaxed text-[var(--color-custom-dark-blue)]/85">
                    {review.text}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!reviews && !loadingReviews && (
        <p className="rounded-xl border border-dashed border-black/10 p-4 text-xs text-[var(--color-custom-dark-blue)]/60">
          Klik “Muat ulasan” untuk mengambil komentar terbaru dari Google Maps.
        </p>
      )}
    </section>
  );
}
