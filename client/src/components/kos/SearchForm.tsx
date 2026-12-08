"use client";

import type { KosOrigin } from "@kost-finder/shared";

const ORIGIN_PRESETS = [
  { label: "XL Smart Tower", value: "XL Center Jakarta" },
  { label: "Tebet", value: "Tebet Jakarta" },
  { label: "Kuningan", value: "Kuningan Jakarta" },
  { label: "Monas", value: "Monas Jakarta" },
  { label: "UI Depok", value: "Universitas Indonesia Depok" },
];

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
  presetQueries: string[];
  selectedQueries: string[];
  toggleQuery: (query: string) => void;
  onSubmit: () => void;
  running: boolean;
  error: string | null;
}) {
  return (
    <section className="rounded-3xl border border-black/5 bg-white p-5 shadow-sm sm:p-6">
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div>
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
              className="w-full rounded-xl border border-black/10 bg-[var(--color-custom-bg)]/60 px-3.5 py-2.5 text-sm text-[var(--color-custom-dark-blue)] outline-none transition placeholder:text-[var(--color-custom-dark-blue)]/40 focus:border-[var(--color-custom-blue)] focus:bg-white"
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
            <p className="mt-3 rounded-xl bg-[#25d366]/10 px-3 py-2 text-[11px] font-semibold text-[#127a3b]">
              ✓ {origin.label} · {origin.lat.toFixed(5)}, {origin.lng.toFixed(5)}
            </p>
          )}

          <div className="mt-5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="radius"
                className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/60"
              >
                Radius maksimum
              </label>
              <span className="rounded-lg bg-[var(--color-custom-dark-blue)] px-2 py-0.5 text-[11px] font-bold text-white">
                {radius < 1000 ? `${radius} m` : `${(radius / 1000).toFixed(1)} km`}
              </span>
            </div>
            <input
              id="radius"
              type="range"
              min={500}
              max={15000}
              step={500}
              value={radius}
              onChange={(event) => setRadius(Number(event.target.value))}
              className="mt-2 w-full accent-[var(--color-custom-blue)]"
            />
            <div className="flex justify-between text-[10px] text-[var(--color-custom-dark-blue)]/40">
              <span>500 m</span>
              <span>15 km</span>
            </div>
          </div>
        </div>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/60">
            Kata kunci pencarian
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {presetQueries.map((query) => {
              const active = selectedQueries.includes(query);
              return (
                <button
                  key={query}
                  type="button"
                  onClick={() => toggleQuery(query)}
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? "border-[var(--color-custom-blue)] bg-[var(--color-custom-blue)] text-white"
                      : "border-black/10 text-[var(--color-custom-dark-blue)]/70 hover:border-[var(--color-custom-blue)]/40 hover:bg-[var(--color-custom-blue)]/10"
                  }`}
                >
                  {query}
                </button>
              );
            })}
          </div>

          <p className="mt-2 text-[10px] leading-relaxed text-[var(--color-custom-dark-blue)]/50">
            Semakin banyak kata kunci, semakin luas cakupan — tapi prosesnya lebih lama
            (Google Maps membatasi ±120 hasil per kata kunci).
          </p>

          <button
            type="button"
            onClick={onSubmit}
            disabled={running || !origin || selectedQueries.length === 0}
            className="mt-4 w-full rounded-xl bg-[var(--color-custom-blue)] px-4 py-3 text-sm font-bold text-white transition hover:bg-[var(--color-custom-dark-blue)] disabled:cursor-not-allowed disabled:opacity-50"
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
