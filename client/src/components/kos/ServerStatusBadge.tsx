"use client";

import {
  SERVER_STATUS,
  type ServerHealthInfo,
  type ServerStatus,
} from "@/lib/kos/server-status";

export default function ServerStatusBadge({
  status,
  attempt,
  health,
  onWakeUp,
  demo = false,
  compact = false,
}: {
  status: ServerStatus;
  attempt: number;
  health: ServerHealthInfo | null;
  onWakeUp: () => void;
  demo?: boolean;
  compact?: boolean;
}) {
  if (demo) {
    return (
      <div
        data-testid="server-status-badge"
        data-status="demo"
        className="inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-custom-dark-blue)]/70 shadow-sm"
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-custom-blue)]" />
        <span className="min-w-0 truncate">
          {compact ? "Demo" : "Mode demo · Tanpa server"}
        </span>
      </div>
    );
  }

  if (status === SERVER_STATUS.ONLINE) {
    const activeJobs = health?.activeJobs ?? 0;
    const tooltip = [
      "Server pencarian siap digunakan",
      typeof health?.latencyMs === "number" ? `${health.latencyMs}ms` : null,
      activeJobs > 0 ? `${activeJobs} job berjalan` : null,
    ]
      .filter(Boolean)
      .join(" · ");

    return (
      <div
        data-testid="server-status-badge"
        data-status={SERVER_STATUS.ONLINE}
        title={tooltip}
        className="inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full border border-[#25d366]/35 bg-[#25d366]/10 px-3 py-1.5 text-xs font-semibold text-[#127a3b] shadow-sm"
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#25d366] opacity-60" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#25d366]" />
        </span>
        <span className="min-w-0 truncate">{compact ? "Aktif" : "Server aktif"}</span>
        {!compact && activeJobs > 0 && (
          <span className="shrink-0 text-[11px] font-medium text-[#127a3b]/80">
            · {activeJobs} aktif
          </span>
        )}
      </div>
    );
  }

  if (status === SERVER_STATUS.CHECKING || status === SERVER_STATUS.WAKING) {
    const label =
      status === SERVER_STATUS.WAKING
        ? compact
          ? "Menyala…"
          : attempt > 1
            ? `Menyalakan server… (${attempt})`
            : "Menyalakan server…"
        : compact
          ? "Cek…"
          : "Memeriksa server…";

    return (
      <div
        data-testid="server-status-badge"
        data-status={status}
        role="status"
        aria-live="polite"
        className="inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 shadow-sm"
      >
        <svg
          className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path
            className="opacity-90"
            fill="currentColor"
            d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
          />
        </svg>
        <span className="min-w-0 truncate">{label}</span>
      </div>
    );
  }

  return (
    <div
      data-testid="server-status-badge"
      data-status={SERVER_STATUS.OFFLINE}
      className="inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full border border-red-200 bg-red-50 py-1 pr-1.5 pl-3 text-xs font-semibold text-red-700 shadow-sm"
    >
      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" />
      <span className="min-w-0 truncate">
        {compact ? "Offline" : "Server tidak aktif"}
      </span>
      <button
        type="button"
        onClick={onWakeUp}
        className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 shadow-xs transition hover:bg-red-100"
      >
        Aktifkan
      </button>
    </div>
  );
}
