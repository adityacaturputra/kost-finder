"use client";

import {
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  WIDE_SEARCH_MIN_RADIUS_METERS,
  type KosProviderId,
  type KosProvidersInfo,
} from "@kost-finder/shared";
import { PROVIDER_OPTIONS } from "@/lib/kos/constants";

export default function ProviderToggle({
  value,
  onChange,
  providersInfo,
  wideSearch = false,
  onWideSearchChange,
  radius = 5000,
  disabled = false,
  compact = false,
}: {
  value: KosProviderId;
  onChange: (provider: KosProviderId) => void;
  providersInfo?: KosProvidersInfo;
  wideSearch?: boolean;
  onWideSearchChange?: (enabled: boolean) => void;
  radius?: number;
  disabled?: boolean;
  compact?: boolean;
}) {
  const gmapsInfo = providersInfo?.providers[KOS_PROVIDER.GMAPS_API];
  const gmapsUnavailableReason =
    gmapsInfo && !gmapsInfo.available
      ? (gmapsInfo.reason ?? "GMAPS_API_KEY belum dikonfigurasi di server.")
      : null;
  const canUseWideSearch = radius > WIDE_SEARCH_MIN_RADIUS_METERS;

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/60">
          Sumber data
        </span>
        {gmapsInfo?.available && (
          <span className="truncate text-[10px] font-semibold text-[#127a3b]">
            {gmapsInfo.runtime === KOS_PROVIDER_RUNTIME.NEXTJS
              ? "Siap via Next.js API (tanpa Chromium)"
              : "Google Maps API siap"}
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Pilih sumber data pencarian"
        className="mt-2 grid grid-cols-2 gap-2 overflow-hidden"
      >
        {PROVIDER_OPTIONS.map((option) => {
          const descriptor = providersInfo?.providers[option.id];
          const isAvailable = descriptor
            ? descriptor.available
            : option.id === KOS_PROVIDER.SCRAPER;
          const isSelected = value === option.id;
          const isOptionDisabled = disabled || !isAvailable;

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={isOptionDisabled}
              title={!isAvailable ? (gmapsUnavailableReason ?? undefined) : undefined}
              onClick={() => onChange(option.id)}
              className={`min-h-[44px] min-w-0 rounded-xl border px-3 py-2 text-left transition ${
                isSelected
                  ? "border-[var(--color-custom-blue)] bg-[var(--color-custom-blue)]/10 text-[var(--color-custom-dark-blue)] shadow-xs"
                  : "border-black/10 bg-[var(--color-custom-bg)]/50 text-[var(--color-custom-dark-blue)]/80 hover:border-[var(--color-custom-blue)]/40 hover:bg-white"
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-xs font-bold">
                  {compact ? option.shortLabel : option.label}
                </span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    isSelected
                      ? "bg-[var(--color-custom-blue)] text-white"
                      : "bg-black/5 text-[var(--color-custom-dark-blue)]/60"
                  }`}
                >
                  {option.badge}
                </span>
              </div>
              {!compact && (
                <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[var(--color-custom-dark-blue)]/60">
                  {option.description}
                </p>
              )}
            </button>
          );
        })}
      </div>

      {gmapsUnavailableReason && (
        <p className="mt-1.5 text-[10px] leading-snug text-[var(--color-custom-dark-blue)]/50">
          Opsi Google Maps API nonaktif: {gmapsUnavailableReason}
        </p>
      )}

      {value === KOS_PROVIDER.GMAPS_API && onWideSearchChange && (
        <label
          className={`mt-2.5 flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
            wideSearch && canUseWideSearch
              ? "border-[var(--color-custom-blue)]/40 bg-[var(--color-custom-blue)]/5"
              : "border-black/10 bg-[var(--color-custom-bg)]/40"
          } ${disabled || !canUseWideSearch ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
        >
          <input
            type="checkbox"
            checked={wideSearch && canUseWideSearch}
            disabled={disabled || !canUseWideSearch}
            onChange={(event) => onWideSearchChange(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-custom-blue)]"
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--color-custom-dark-blue)]">
              <span>Sebar pencarian (multi-titik)</span>
              <span className="rounded-full bg-[var(--color-custom-blue)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--color-custom-dark-blue)]">
                5 zona
              </span>
            </span>
            <span className="mt-0.5 block text-[10px] leading-snug text-[var(--color-custom-dark-blue)]/60">
              {!canUseWideSearch
                ? "Tersedia saat radius > 1,5 km (1 titik pusat sudah mencakup radius ini)."
                : wideSearch
                  ? "Memecah ke Pusat, Utara, Timur, Selatan & Barat agar menjangkau hingga pinggir radius (~5× kuota API)."
                  : "Standar 1 titik pusat (maks ~60 hasil/kata kunci). Aktifkan untuk menjangkau radius besar lebih merata."}
            </span>
          </span>
        </label>
      )}
    </div>
  );
}
