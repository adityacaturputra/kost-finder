"use client";

import type {
  KosOrigin,
  KosProviderId,
  KosProvidersInfo,
} from "@kost-finder/shared";
import { ORIGIN_PRESETS, RADIUS_LIMITS } from "@/lib/kos/constants";
import { formatDistance } from "@/lib/kos/format";
import ProviderToggle from "./ProviderToggle";
import QueryPicker from "./QueryPicker";

export default function SearchForm({
  originQuery,
  setOriginQuery,
  origin,
  resolving,
  onResolve,
  radius,
  setRadius,
  presetQueries,
  selectedQueries,
  toggleQuery,
  provider,
  onProviderChange,
  providersInfo,
  wideSearch,
  onWideSearchChange,
  onSubmit,
  running,
  error,
}: {
  originQuery: string;
  setOriginQuery: (value: string) => void;
  origin: KosOrigin | null;
  resolving: boolean;
  onResolve: () => void;
  radius: number;
  setRadius: (value: number) => void;
  presetQueries: readonly string[];
  selectedQueries: readonly string[];
  toggleQuery: (query: string) => void;
  provider: KosProviderId;
  onProviderChange: (provider: KosProviderId) => void;
  providersInfo?: KosProvidersInfo;
  wideSearch: boolean;
  onWideSearchChange: (enabled: boolean) => void;
  onSubmit: () => void;
  running: boolean;
  error: string | null;
}) {
  return (
    <section className="rounded-3xl border border-black/5 bg-white p-5 shadow-sm sm:p-6">
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0">
          <label
            htmlFor="origin"
            className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/60"
          >
            Lokasi acuan (dari mana?)
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id="origin"
              value={originQuery}
              onChange={(event) => setOriginQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onResolve();
              }}
              placeholder="Nama tempat, alamat, atau tempel URL Google Maps"
              className="min-w-0 w-full rounded-xl border border-black/10 bg-[var(--color-custom-bg)]/60 px-3.5 py-2.5 text-sm text-[var(--color-custom-dark-blue)] outline-none transition placeholder:text-[var(--color-custom-dark-blue)]/40 focus:border-[var(--color-custom-blue)] focus:bg-white"
            />
            <button
              type="button"
              onClick={onResolve}
              disabled={resolving || !originQuery.trim()}
              className="shrink-0 rounded-xl border border-[var(--color-custom-blue)]/40 px-4 py-2.5 text-xs font-bold text-[var(--color-custom-dark-blue)] transition hover:bg-[var(--color-custom-blue)]/10 disabled:opacity-50"
            >
              {resolving ? "Mencari…" : "Cek lokasi"}
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {ORIGIN_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setOriginQuery(preset.value)}
                className="rounded-full bg-black/5 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-custom-dark-blue)]/80 transition hover:bg-[var(--color-custom-blue)]/15"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {origin && (
            <p className="mt-3 break-words rounded-xl bg-[#25d366]/10 px-3 py-2 text-[11px] font-semibold text-[#127a3b]">
              ✓ {origin.label} · {origin.lat.toFixed(5)}, {origin.lng.toFixed(5)}
            </p>
          )}

          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="radius"
                className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/60"
              >
                Radius maksimum
              </label>
              <span className="shrink-0 rounded-lg bg-[var(--color-custom-dark-blue)] px-2 py-0.5 text-[11px] font-bold text-white">
                {formatDistance(radius, 1)}
              </span>
            </div>
            <input
              id="radius"
              type="range"
              min={RADIUS_LIMITS.MIN}
              max={RADIUS_LIMITS.MAX}
              step={RADIUS_LIMITS.STEP}
              value={radius}
              onChange={(event) => setRadius(Number(event.target.value))}
              className="mt-2 w-full accent-[var(--color-custom-blue)]"
            />
            <div className="flex justify-between text-[10px] text-[var(--color-custom-dark-blue)]/40">
              <span>{formatDistance(RADIUS_LIMITS.MIN, 0)}</span>
              <span>{formatDistance(RADIUS_LIMITS.MAX, 0)}</span>
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <ProviderToggle
            value={provider}
            onChange={onProviderChange}
            providersInfo={providersInfo}
            wideSearch={wideSearch}
            onWideSearchChange={onWideSearchChange}
            radius={radius}
            disabled={running}
          />

          <QueryPicker
            presetQueries={presetQueries}
            selectedQueries={selectedQueries}
            toggleQuery={toggleQuery}
          />

          <button
            type="button"
            onClick={onSubmit}
            disabled={running || !origin || selectedQueries.length === 0}
            className="w-full rounded-xl bg-[var(--color-custom-blue)] px-4 py-3 text-sm font-bold text-white transition hover:bg-[var(--color-custom-dark-blue)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? "Sedang mencari kosan…" : "Cari Kosan"}
          </button>

          {!origin && (
            <p className="mt-2 text-[11px] font-semibold text-[var(--color-custom-dark-blue)]/50">
              Tentukan lokasi acuan dulu (klik “Cek lokasi”).
            </p>
          )}

          {error && (
            <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
