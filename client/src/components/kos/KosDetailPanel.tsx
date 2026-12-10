"use client";

import { useEffect, useRef } from "react";
import type { KosItem, KosProviderId, KosReview } from "@kost-finder/shared";
import { formatDistance } from "@/lib/kos/format";
import KosReviewsSection from "./KosReviewsSection";
import Stars, { STAR_SIZE } from "./Stars";

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/50">
        {label}
      </dt>
      <dd className="mt-0.5 min-w-0 break-words text-[13px] font-medium leading-snug text-[var(--color-custom-dark-blue)]">
        {value}
      </dd>
    </div>
  );
}

export default function KosDetailPanel({
  item,
  reviews,
  loadingReviews,
  onLoadReviews,
  provider,
  canFallbackToScraper = false,
  onLoadReviewsViaScraper,
  onClose,
}: {
  item: KosItem;
  reviews: KosReview[] | null;
  loadingReviews: boolean;
  onLoadReviews: () => void;
  provider?: KosProviderId;
  canFallbackToScraper?: boolean;
  onLoadReviewsViaScraper?: () => void;
  onClose?: () => void;
}) {
  const wa = item.whatsappLink;
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [item.id]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-black/5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words text-lg font-bold leading-tight text-[var(--color-custom-dark-blue)]">
              {item.name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Stars rating={item.rating} reviewCount={item.reviewCount} size={STAR_SIZE.MD} />
              {item.category && (
                <span className="rounded-full bg-[var(--color-custom-blue)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--color-custom-blue)]">
                  {item.category}
                </span>
              )}
              <span className="rounded-full bg-[var(--color-custom-dark-blue)] px-2 py-0.5 text-[11px] font-bold text-white">
                {formatDistance(item.distance)}
              </span>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--color-custom-dark-blue)]/60 hover:bg-black/5 lg:hidden"
            >
              ✕
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {item.phone && (
            <a
              href={`tel:${item.phone}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-custom-blue)] px-3 py-2 text-xs font-bold text-white transition hover:bg-[var(--color-custom-dark-blue)]"
            >
              Telepon · {item.phone}
            </a>
          )}
          {wa && (
            <a
              href={wa}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#25d366] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#1eb457]"
            >
              WhatsApp
            </a>
          )}
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-custom-blue)]/40 px-3 py-2 text-xs font-bold text-[var(--color-custom-dark-blue)] transition hover:bg-[var(--color-custom-blue)]/10"
          >
            Buka Google Maps ↗
          </a>
          {item.website && (
            <a
              href={item.website}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 px-3 py-2 text-xs font-bold text-[var(--color-custom-dark-blue)]/80 transition hover:bg-black/5"
            >
              Website ↗
            </a>
          )}
        </div>
      </div>

      <div ref={bodyRef} className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="min-w-0 sm:col-span-2">
            <DetailRow label="Alamat" value={item.address} />
          </div>
          <DetailRow label="Kisaran harga" value={item.priceRange} />
          <DetailRow label="Jam buka" value={item.hours} />
          <DetailRow label="Plus Code" value={item.plusCode} />
          <DetailRow label="Foto" value={item.photoCount} />
          <DetailRow
            label="Koordinat"
            value={
              <span className="font-mono text-[12px]">
                {item.lat}, {item.lng}
              </span>
            }
          />
          <DetailRow
            label="Sumber WhatsApp"
            value={
              item.whatsapp
                ? "Link resmi dari Google Maps"
                : wa
                  ? "Turunan nomor telepon"
                  : null
            }
          />
        </dl>

        <KosReviewsSection
          reviewCount={item.reviewCount}
          reviews={reviews}
          loadingReviews={loadingReviews}
          onLoadReviews={onLoadReviews}
          provider={provider}
          canFallbackToScraper={canFallbackToScraper}
          onLoadReviewsViaScraper={onLoadReviewsViaScraper}
        />
      </div>
    </div>
  );
}
