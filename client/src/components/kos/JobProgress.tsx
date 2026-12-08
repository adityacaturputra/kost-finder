"use client";

import { isTerminalJobStatus, type KosJob } from "@kost-finder/shared";

export type StreamConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "closed";

const LABEL: Record<string, string> = {
  queued: "Menunggu antrean",
  searching: "Mencari di Google Maps",
  enriching: "Mengambil detail kontak",
  done: "Selesai",
  error: "Gagal",
  cancelled: "Dibatalkan",
};

export default function JobProgress({
  job,
  streamState = "idle",
  onCancel,
  cancelling = false,
}: {
  job: KosJob;
  streamState?: StreamConnectionState;
  onCancel?: () => void;
  cancelling?: boolean;
}) {
  const progress = job.progress;
  const total = progress.total ?? job.items.length;
  const done = progress.done ?? 0;
  const percent =
    job.status === "done"
      ? 100
      : job.status === "enriching" && total > 0
        ? Math.min(99, Math.round((done / total) * 100))
        : job.status === "searching" && progress.queryTotal
          ? Math.min(
              35,
              Math.max(
                8,
                Math.round(((progress.queryIndex ?? 1) / progress.queryTotal) * 35),
              ),
            )
          : job.status === "searching"
            ? 8
            : 0;

  const withPhone = job.items.filter((item) => item.phone).length;
  const withWa = job.items.filter((item) => item.whatsappLink).length;
  const isActive = !isTerminalJobStatus(job.status);

  return (
    <section className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-bold text-[var(--color-custom-dark-blue)]">
            {LABEL[job.status] ?? job.status}
            <span className="ml-2 text-xs font-medium text-[var(--color-custom-dark-blue)]/60">
              {progress.message}
            </span>
          </p>

          {isActive && streamState === "connected" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#25d366]/15 px-2 py-0.5 text-[10px] font-bold text-[#127a3b]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#25d366]" />
              Live SSE
            </span>
          )}

          {isActive && streamState === "reconnecting" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
              Menghubungkan ulang…
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <p className="text-xs font-semibold text-[var(--color-custom-dark-blue)]/60">
            {job.items.length} kosan · {withPhone} telepon · {withWa} WhatsApp
          </p>

          {isActive && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={cancelling}
              className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
            >
              {cancelling ? "Membatalkan…" : "Batalkan"}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-black/5">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            job.status === "error"
              ? "bg-red-400"
              : job.status === "cancelled"
                ? "bg-amber-400"
                : "bg-[var(--color-custom-blue)]"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--color-custom-dark-blue)]/50">
        <span>
          {job.status === "enriching" || job.status === "done"
            ? `${done}/${total} detail`
            : job.items.length > 0
              ? `${job.items.length} kosan ditemukan sejauh ini`
              : "menghitung hasil…"}
          {progress.queryTotal
            ? ` · kata kunci ${progress.queryIndex ?? 1}/${progress.queryTotal}`
            : ""}
        </span>
        <span>{percent}%</span>
      </div>

      {job.log.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[10px] leading-relaxed text-[var(--color-custom-dark-blue)]/40">
          {job.log.slice(-3).map((line, index) => (
            <li key={index} className="truncate">
              {line}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
