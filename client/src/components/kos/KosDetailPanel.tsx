"use client";

import { useEffect, useRef } from "react";
import type { KosItem, KosReview } from "@kost-finder/shared";
import Stars from "./Stars";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-[10px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/50">
        {label}
      </dt>
      <dd className="mt-0.5 text-[13px] font-medium leading-snug text-[var(--color-custom-dark-blue)]">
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
  onClose,
}: {
  item: KosItem;
  reviews: KosReview[] | null;
  loadingReviews: boolean;
  onLoadReviews: () => void;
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
            <h2 className="text-lg font-bold leading-tight text-[var(--color-custom-dark-blue)]">
              {item.name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Stars rating={item.rating} reviewCount={item.reviewCount} size="md" />
              {item.category && (
                <span className="rounded-full bg-[var(--color-custom-blue)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--color-custom-blue)]">
                  {item.category}
                </span>
              )}
              <span className="rounded-full bg-[var(--color-custom-dark-blue)] px-2 py-0.5 text-[11px] font-bold text-white">
                {item.distance < 1000
                  ? `${Math.round(item.distance)} m`
                  : `${(item.distance / 1000).toFixed(2)} km`}
              </span>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail"
              className="rounded-full p-2 text-[var(--color-custom-dark-blue)]/60 hover:bg-black/5 lg:hidden"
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
          <div className="sm:col-span-2">
            <Row label="Alamat" value={item.address} />
          </div>
          <Row label="Kisaran harga" value={item.priceRange} />
          <Row label="Jam buka" value={item.hours} />
          <Row label="Plus Code" value={item.plusCode} />
          <Row label="Foto" value={item.photoCount} />
          <Row
            label="Koordinat"
            value={
              <span className="font-mono text-[12px]">
                {item.lat}, {item.lng}
              </span>
            }
          />
          <Row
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

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--color-custom-dark-blue)]">
              Ulasan Google Maps
              {typeof item.reviewCount === "number" && item.reviewCount > 0
                ? ` (${item.reviewCount})`
                : ""}
            </h3>
            <button
              type="button"
              onClick={onLoadReviews}
              disabled={loadingReviews}
              className="rounded-lg border border-black/10 px-2.5 py-1 text-[11px] font-bold text-[var(--color-custom-dark-blue)] transition hover:bg-black/5 disabled:opacity-50"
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
            <p className="rounded-xl bg-black/5 p-4 text-xs text-[var(--color-custom-dark-blue)]/70">
              Belum ada ulasan teks untuk kosan ini.
            </p>
          )}

          {!loadingReviews && reviews && reviews.length > 0 && (
            <ul className="space-y-3">
              {reviews.map((review, index) => (
                <li
                  key={`${review.author}-${index}`}
                  className="rounded-xl border border-black/5 bg-white p-3 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-custom-blue)]/15 text-[11px] font-bold text-[var(--color-custom-blue)]">
                        {(review.author ?? "?").slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-xs font-bold text-[var(--color-custom-dark-blue)]">
                          {review.author ?? "Anonim"}
                        </p>
                        <p className="text-[10px] text-[var(--color-custom-dark-blue)]/50">
                          {[review.meta, review.date].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </div>
                    {review.rating && (
                      <span className="text-[11px] font-bold text-[#f0a500]">
                        {"★".repeat(review.rating)}
                        <span className="text-black/15">
                          {"★".repeat(5 - review.rating)}
                        </span>
                      </span>
                    )}
                  </div>
                  {review.text && (
                    <p className="mt-2 text-[13px] leading-relaxed text-[var(--color-custom-dark-blue)]/85">
                      {review.text}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {!reviews && !loadingReviews && (
            <p className="rounded-xl border border-dashed border-black/10 p-4 text-xs text-[var(--color-custom-dark-blue)]/60">
              Klik “Muat ulasan” untuk mengambil komentar terbaru dari Google Maps.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
