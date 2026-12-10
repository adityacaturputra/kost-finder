"use client";

import { useState } from "react";
import { KOS_PROVIDER, type KosProviderId } from "@kost-finder/shared";
import { formatDistance } from "@/lib/kos/format";
import {
  HISTORY_LIMITS,
  type SavedSearchEntry,
} from "@/lib/kos/search-history-storage";

const PROVIDER_LABELS: Record<KosProviderId, string> = {
  [KOS_PROVIDER.GMAPS_API]: "Maps API",
  [KOS_PROVIDER.SCRAPER]: "Scraper",
};

function formatSavedTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function SearchHistoryPanel({
  entries,
  activeJobId,
  autoSave,
  canSaveCurrent,
  isCurrentJobSaved,
  running,
  onSelect,
  onSaveCurrent,
  onRemove,
  onClearAll,
  onToggleAutoSave,
}: {
  entries: readonly SavedSearchEntry[];
  activeJobId: string | null;
  autoSave: boolean;
  canSaveCurrent: boolean;
  isCurrentJobSaved: boolean;
  running: boolean;
  onSelect: (entry: SavedSearchEntry) => void;
  onSaveCurrent: () => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onToggleAutoSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <section className="overflow-hidden rounded-2xl border border-black/5 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev);
            setConfirmClear(false);
          }}
          aria-expanded={open}
          className="flex min-w-0 items-center gap-2 text-left text-xs font-bold text-[var(--color-custom-dark-blue)] transition hover:text-[var(--color-custom-blue)]"
        >
          <span aria-hidden="true" className="text-[10px]">
            {open ? "▼" : "▶"}
          </span>
          <span className="truncate">Riwayat Pencarian</span>
          <span className="shrink-0 rounded-full bg-[var(--color-custom-light-gray)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-custom-dark-blue)]">
            {entries.length}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {canSaveCurrent && !isCurrentJobSaved && (
            <button
              type="button"
              onClick={onSaveCurrent}
              className="rounded-lg bg-[var(--color-custom-blue)] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[var(--color-custom-dark-blue)]"
            >
              Simpan hasil ini
            </button>
          )}
          {canSaveCurrent && isCurrentJobSaved && (
            <span className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
              Tersimpan
            </span>
          )}
          <button
            type="button"
            onClick={onToggleAutoSave}
            aria-pressed={autoSave}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              autoSave
                ? "border-[var(--color-custom-blue)]/40 bg-[var(--color-custom-blue)]/10 text-[var(--color-custom-dark-blue)]"
                : "border-black/10 text-[var(--color-custom-dark-blue)]/60"
            }`}
          >
            Auto-simpan: {autoSave ? "Aktif" : "Mati"}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-black/5 px-4 py-3">
          {entries.length === 0 ? (
            <p className="text-xs text-[var(--color-custom-dark-blue)]/60">
              Belum ada riwayat tersimpan. Hasil pencarian akan otomatis disimpan di
              browser agar bisa dibuka lagi tanpa menghabiskan kuota API.
            </p>
          ) : (
            <div className="space-y-3">
              <ul className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-0.5 md:grid-cols-2">
                {entries.map((entry) => {
                  const isActive = entry.id === activeJobId;
                  const cachedReviewCount = entry.reviewCache
                    ? Object.keys(entry.reviewCache).length
                    : 0;
                  const providerLabel = entry.provider
                    ? PROVIDER_LABELS[entry.provider]
                    : null;
                  return (
                    <li
                      key={entry.id}
                      className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                        isActive
                          ? "border-[var(--color-custom-blue)] bg-[var(--color-custom-blue)]/5"
                          : "border-black/10 hover:border-[var(--color-custom-blue)]/50"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => onSelect(entry)}
                        className="min-w-0 flex-1 text-left disabled:opacity-50"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-[var(--color-custom-dark-blue)]">
                            {entry.origin.label}
                          </span>
                          {isActive && (
                            <span className="shrink-0 rounded bg-[var(--color-custom-blue)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Dibuka
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-[11px] text-[var(--color-custom-dark-blue)]/65">
                          {entry.total} kosan · {formatDistance(entry.maxDistance)}
                          {providerLabel ? ` · ${providerLabel}` : ""} ·{" "}
                          {formatSavedTime(entry.savedAt)}
                        </p>
                        {cachedReviewCount > 0 && (
                          <p className="mt-0.5 text-[10px] font-semibold text-[var(--color-custom-blue)]">
                            Termasuk ulasan dari {cachedReviewCount} kos
                          </p>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemove(entry.id)}
                        aria-label={`Hapus riwayat ${entry.origin.label}`}
                        className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--color-custom-dark-blue)]/55 transition hover:bg-red-50 hover:text-red-600"
                      >
                        Hapus
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2 text-[11px] text-[var(--color-custom-dark-blue)]/60">
                <span>
                  Tersimpan lokal di browser (maks. {HISTORY_LIMITS.MAX_ENTRIES} riwayat ·
                  klik untuk muat ulang tanpa kuota API)
                </span>
                {confirmClear ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClearAll();
                        setConfirmClear(false);
                      }}
                      className="rounded-lg bg-red-600 px-2.5 py-1 font-bold text-white transition hover:bg-red-700"
                    >
                      Ya, hapus semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="rounded-lg border border-black/10 px-2 py-1 font-semibold text-[var(--color-custom-dark-blue)]"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="font-semibold text-red-600/80 transition hover:text-red-600 hover:underline"
                  >
                    Hapus semua
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
