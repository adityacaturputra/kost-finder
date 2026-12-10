"use client";

import { EXPORT_FORMAT, type ExportFormat } from "@kost-finder/shared";
import { PDF_LAYOUT, type PdfLayout } from "@/lib/kos/export-pdf-data";
import {
  MIN_RATING_OPTIONS,
  SORT_OPTIONS,
  parseSortKey,
  type SortKey,
} from "@/lib/kos/use-kos-filters";

export type { SortKey };

export default function ResultToolbar({
  count,
  text,
  setText,
  sort,
  setSort,
  onlyWhatsApp,
  setOnlyWhatsApp,
  onlyPhone,
  setOnlyPhone,
  minRating,
  setMinRating,
  onExport,
  onExportPdf,
  exportDisabled,
  exportingPdfLayout = null,
  compact = false,
}: {
  count: number;
  text: string;
  setText: (value: string) => void;
  sort: SortKey;
  setSort: (value: SortKey) => void;
  onlyWhatsApp: boolean;
  setOnlyWhatsApp: (value: boolean) => void;
  onlyPhone: boolean;
  setOnlyPhone: (value: boolean) => void;
  minRating: number;
  setMinRating: (value: number) => void;
  onExport: (format: ExportFormat) => void;
  onExportPdf: (layout: PdfLayout) => void;
  exportDisabled: boolean;
  exportingPdfLayout?: PdfLayout | null;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 overflow-hidden rounded-2xl border border-black/5 bg-white p-3 shadow-sm">
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Cari nama / alamat…"
        className="min-w-[140px] flex-1 rounded-lg border border-black/10 px-3 py-1.5 text-xs text-[var(--color-custom-dark-blue)] outline-none focus:border-[var(--color-custom-blue)]"
      />

      <select
        value={sort}
        onChange={(event) => setSort(parseSortKey(event.target.value))}
        className="min-w-0 rounded-lg border border-black/10 px-2 py-1.5 text-xs font-semibold text-[var(--color-custom-dark-blue)] outline-none focus:border-[var(--color-custom-blue)]"
        aria-label="Urutkan"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <select
        value={minRating}
        onChange={(event) => setMinRating(Number(event.target.value))}
        className="min-w-0 rounded-lg border border-black/10 px-2 py-1.5 text-xs font-semibold text-[var(--color-custom-dark-blue)] outline-none focus:border-[var(--color-custom-blue)]"
        aria-label="Rating minimum"
      >
        {MIN_RATING_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => setOnlyWhatsApp(!onlyWhatsApp)}
        aria-pressed={onlyWhatsApp}
        className={`min-w-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
          onlyWhatsApp
            ? "border-[#25d366] bg-[#25d366]/15 text-[#127a3b]"
            : "border-black/10 text-[var(--color-custom-dark-blue)]/70"
        }`}
      >
        {compact ? "WA" : "Ada WhatsApp"}
      </button>

      <button
        type="button"
        onClick={() => setOnlyPhone(!onlyPhone)}
        aria-pressed={onlyPhone}
        className={`min-w-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
          onlyPhone
            ? "border-[var(--color-custom-blue)] bg-[var(--color-custom-blue)]/15 text-[var(--color-custom-blue)]"
            : "border-black/10 text-[var(--color-custom-dark-blue)]/70"
        }`}
      >
        {compact ? "Telp" : "Ada telepon"}
      </button>

      <div className="ml-auto flex flex-wrap items-center gap-1.5 border-black/10 sm:gap-2 sm:border-l sm:pl-3">
        <span className="whitespace-nowrap px-1 text-xs font-bold text-[var(--color-custom-dark-blue)]/60">
          {count} hasil
        </span>
        <button
          type="button"
          onClick={() => onExportPdf(PDF_LAYOUT.MOBILE)}
          disabled={exportDisabled || count === 0 || exportingPdfLayout !== null}
          title={
            count === 0
              ? "Tidak ada hasil sesuai filter aktif"
              : "Unduh PDF versi Mobile (1 kolom kartu, nyaman dibaca di HP tanpa zoom)"
          }
          className="whitespace-nowrap rounded-lg bg-[var(--color-custom-blue)] px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-[var(--color-custom-dark-blue)] disabled:opacity-40"
        >
          {exportingPdfLayout === PDF_LAYOUT.MOBILE
            ? "Membuat…"
            : compact
              ? "PDF HP"
              : "PDF Mobile"}
        </button>
        <button
          type="button"
          onClick={() => onExportPdf(PDF_LAYOUT.DESKTOP)}
          disabled={exportDisabled || count === 0 || exportingPdfLayout !== null}
          title={
            count === 0
              ? "Tidak ada hasil sesuai filter aktif"
              : "Unduh PDF versi Desktop (tabel A4 landscape)"
          }
          className="whitespace-nowrap rounded-lg bg-[var(--color-custom-dark-blue)] px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-[var(--color-custom-blue)] disabled:opacity-40"
        >
          {exportingPdfLayout === PDF_LAYOUT.DESKTOP
            ? "Membuat…"
            : compact
              ? "PDF PC"
              : "PDF Desktop"}
        </button>
        <button
          type="button"
          onClick={() => onExport(EXPORT_FORMAT.MD)}
          disabled={exportDisabled}
          className="whitespace-nowrap rounded-lg border border-black/10 px-2.5 py-1.5 text-xs font-bold text-[var(--color-custom-dark-blue)] transition hover:bg-black/5 disabled:opacity-40"
        >
          {compact ? ".md" : "Export .md"}
        </button>
        <button
          type="button"
          onClick={() => onExport(EXPORT_FORMAT.JSON)}
          disabled={exportDisabled}
          className="whitespace-nowrap rounded-lg border border-black/10 px-2.5 py-1.5 text-xs font-bold text-[var(--color-custom-dark-blue)] transition hover:bg-black/5 disabled:opacity-40"
        >
          JSON
        </button>
      </div>
    </div>
  );
}
