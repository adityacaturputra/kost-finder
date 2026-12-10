"use client";

import { useMemo } from "react";
import {
  KOS_JOB_STATUS,
  isTerminalJobStatus,
  type KosJob,
  type KosJobStatus,
} from "@kost-finder/shared";
import { PROVIDER_SHORT_LABELS } from "@/lib/kos/constants";
import { computeJobProgressPercent } from "@/lib/kos/format";
import { computeKosStats } from "@/lib/kos/use-kos-filters";
import { STREAM_STATE, type StreamConnectionState } from "@/lib/kos/use-kos-job";

export type { StreamConnectionState };

const STATUS_LABELS: Record<KosJobStatus, string> = {
  [KOS_JOB_STATUS.QUEUED]: "Menunggu antrean",
  [KOS_JOB_STATUS.SEARCHING]: "Mencari di Google Maps",
  [KOS_JOB_STATUS.ENRICHING]: "Mengambil detail kontak",
  [KOS_JOB_STATUS.DONE]: "Selesai",
  [KOS_JOB_STATUS.ERROR]: "Gagal",
  [KOS_JOB_STATUS.CANCELLED]: "Dibatalkan",
};

const BAR_COLORS: Record<KosJobStatus, string> = {
  [KOS_JOB_STATUS.QUEUED]: "bg-[var(--color-custom-blue)]",
  [KOS_JOB_STATUS.SEARCHING]: "bg-[var(--color-custom-blue)]",
  [KOS_JOB_STATUS.ENRICHING]: "bg-[var(--color-custom-blue)]",
  [KOS_JOB_STATUS.DONE]: "bg-[var(--color-custom-blue)]",
  [KOS_JOB_STATUS.ERROR]: "bg-red-400",
  [KOS_JOB_STATUS.CANCELLED]: "bg-amber-400",
};

export default function JobProgress({
  job,
  streamState = STREAM_STATE.IDLE,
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
  const percent = computeJobProgressPercent(job);
  const { withPhone, withWa } = useMemo(() => computeKosStats(job.items), [job.items]);
  const isActive = !isTerminalJobStatus(job.status);

  return (
    <section className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="min-w-0 text-sm font-bold text-[var(--color-custom-dark-blue)]">
            {STATUS_LABELS[job.status]}
            <span className="ml-2 text-xs font-medium text-[var(--color-custom-dark-blue)]/60">
              {progress.message}
            </span>
          </p>

          {job.provider && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--color-custom-blue)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--color-custom-dark-blue)]">
              {PROVIDER_SHORT_LABELS[job.provider]}
              {job.wideSearch ? " · 5 zona" : ""}
            </span>
          )}

          {isActive && streamState === STREAM_STATE.CONNECTED && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#25d366]/15 px-2 py-0.5 text-[10px] font-bold text-[#127a3b]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#25d366]" />
              Live SSE
            </span>
          )}

          {isActive && streamState === STREAM_STATE.RECONNECTING && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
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
          className={`h-full rounded-full transition-all duration-500 ${BAR_COLORS[job.status]}`}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--color-custom-dark-blue)]/50">
        <span className="min-w-0 truncate">
          {job.status === KOS_JOB_STATUS.ENRICHING || job.status === KOS_JOB_STATUS.DONE
            ? `${done}/${total} detail`
            : job.items.length > 0
              ? `${job.items.length} kosan ditemukan sejauh ini`
              : "menghitung hasil…"}
          {progress.queryTotal
            ? ` · kata kunci ${progress.queryIndex ?? 1}/${progress.queryTotal}`
            : ""}
        </span>
        <span className="shrink-0">{percent}%</span>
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
