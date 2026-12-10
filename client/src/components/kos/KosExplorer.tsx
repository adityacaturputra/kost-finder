"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_ORIGIN,
  UI_PRESET_QUERIES,
  type ExportFormat,
  type KosOrigin,
} from "@kost-finder/shared";
import { ServerWakingError, downloadKosExport, geocodeOrigin } from "@/lib/kos/api";
import { DEFAULT_SELECTED_QUERIES, RADIUS_LIMITS } from "@/lib/kos/constants";
import { DEMO_ORIGIN, makeDemoJob } from "@/lib/kos/demo";
import { useKosFilters } from "@/lib/kos/use-kos-filters";
import { useKosJob } from "@/lib/kos/use-kos-job";
import { useKosReviews } from "@/lib/kos/use-kos-reviews";
import { useServerStatus } from "@/lib/kos/use-server-status";
import JobProgress from "./JobProgress";
import KosResultsLayout from "./KosResultsLayout";
import ResultToolbar from "./ResultToolbar";
import SearchForm from "./SearchForm";
import ServerStatusBadge from "./ServerStatusBadge";
import StatsGrid from "./StatsGrid";

export default function KosExplorer({ demo = false }: { demo?: boolean }) {
  const [originQuery, setOriginQuery] = useState(
    demo ? "Demo (data contoh)" : "XL Center Jakarta",
  );
  const [origin, setOrigin] = useState<KosOrigin | null>(
    demo ? DEMO_ORIGIN : DEFAULT_ORIGIN,
  );
  const [resolving, setResolving] = useState(false);
  const [radius, setRadius] = useState<number>(
    demo ? RADIUS_LIMITS.DEFAULT_DEMO : RADIUS_LIMITS.DEFAULT_LIVE,
  );
  const [selectedQueries, setSelectedQueries] = useState<string[]>([
    ...DEFAULT_SELECTED_QUERIES,
  ]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      geocodeAbortRef.current?.abort();
    };
  }, []);

  const [initialDemoJob] = useState(() => (demo ? makeDemoJob() : null));
  const serverCallbacksRef = useRef({
    markOnline: () => {},
    markWaking: () => {},
  });
  const notifyOnline = useCallback(
    () => serverCallbacksRef.current.markOnline(),
    [],
  );
  const notifyWaking = useCallback(
    () => serverCallbacksRef.current.markWaking(),
    [],
  );

  const {
    job,
    streamState,
    running,
    cancelling,
    error,
    setError,
    startSearch,
    cancelSearch,
  } = useKosJob({
    initialJob: initialDemoJob,
    markOnline: notifyOnline,
    markWaking: notifyWaking,
  });

  const {
    status: backendStatus,
    attempt: backendAttempt,
    health: backendHealth,
    wakeUp: wakeBackend,
    markOnline,
    markWaking,
  } = useServerStatus({ enabled: !demo, paused: running });

  useEffect(() => {
    serverCallbacksRef.current = { markOnline, markWaking };
  }, [markOnline, markWaking]);

  const { reviewCache, loadingReviews, loadReviews, resetReviews } = useKosReviews({
    isDemo: demo,
    onError: setError,
  });

  const items = useMemo(() => job?.items ?? [], [job]);
  const filters = useKosFilters(items);
  const selected = useMemo(
    () => items.find((item) => item.id === selectedId) ?? null,
    [items, selectedId],
  );

  const resolveOrigin = useCallback(async () => {
    if (!originQuery.trim()) return;
    geocodeAbortRef.current?.abort();
    const controller = new AbortController();
    geocodeAbortRef.current = controller;
    setResolving(true);
    setError(null);
    try {
      const resolved = await geocodeOrigin(originQuery, controller.signal);
      if (controller.signal.aborted) return;
      markOnline();
      setOrigin(resolved);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof ServerWakingError) markWaking();
      setError(err instanceof Error ? err.message : "Gagal mencari lokasi");
    } finally {
      if (geocodeAbortRef.current === controller) {
        geocodeAbortRef.current = null;
        setResolving(false);
      }
    }
  }, [originQuery, markOnline, markWaking, setError]);

  const toggleQuery = useCallback((query: string) => {
    setSelectedQueries((current) =>
      current.includes(query)
        ? current.filter((item) => item !== query)
        : [...current, query],
    );
  }, []);

  const handleStartSearch = useCallback(() => {
    setSelectedId(null);
    resetReviews();
    void startSearch(origin, radius, selectedQueries);
  }, [origin, radius, resetReviews, selectedQueries, startSearch]);

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (!job || job.items.length === 0) return;
      try {
        await downloadKosExport({
          items: job.items,
          origin: job.origin,
          maxDistance: job.maxDistance,
          format,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal export data");
      }
    },
    [job, setError],
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-custom-blue)]">
            Personal tool
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[var(--color-custom-dark-blue)] sm:text-4xl">
            Kos Finder
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-custom-dark-blue)]/70">
            Cari kosan dari Google Maps untuk lokasi mana pun: jarak dari titik acuan,
            nomor telepon, WhatsApp, rating, alamat, sampai komentar ulasannya. Hasil
            langsung tampil secara streaming (SSE) saat ditemukan.
          </p>
        </div>

        <div className="pt-1">
          <ServerStatusBadge
            status={backendStatus}
            attempt={backendAttempt}
            health={backendHealth}
            onWakeUp={wakeBackend}
            demo={demo}
          />
        </div>
      </header>

      {demo && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-700">
          Mode demo — daftar di bawah adalah contoh statis untuk preview tampilan.
          Buka <Link href="/" className="underline">halaman utama</Link> untuk mencari data asli dari Google Maps.
        </p>
      )}

      <SearchForm
        originQuery={originQuery}
        setOriginQuery={setOriginQuery}
        origin={origin}
        resolving={resolving}
        onResolve={resolveOrigin}
        radius={radius}
        setRadius={setRadius}
        presetQueries={UI_PRESET_QUERIES}
        selectedQueries={selectedQueries}
        toggleQuery={toggleQuery}
        onSubmit={handleStartSearch}
        running={running}
        error={error}
      />

      {job && (
        <JobProgress
          job={job}
          streamState={streamState}
          onCancel={!demo ? cancelSearch : undefined}
          cancelling={cancelling}
        />
      )}

      {items.length > 0 && <StatsGrid total={items.length} stats={filters.stats} />}

      {items.length > 0 && (
        <ResultToolbar
          count={filters.visibleItems.length}
          text={filters.text}
          setText={filters.setText}
          sort={filters.sort}
          setSort={filters.setSort}
          onlyWhatsApp={filters.onlyWhatsApp}
          setOnlyWhatsApp={filters.setOnlyWhatsApp}
          onlyPhone={filters.onlyPhone}
          setOnlyPhone={filters.setOnlyPhone}
          minRating={filters.minRating}
          setMinRating={filters.setMinRating}
          onExport={handleExport}
          exportDisabled={items.length === 0}
        />
      )}

      {(items.length > 0 || running) && (
        <KosResultsLayout
          visibleItems={filters.visibleItems}
          selected={selected}
          selectedId={selectedId}
          onSelectId={setSelectedId}
          running={running}
          reviewCache={reviewCache}
          loadingReviews={loadingReviews}
          onLoadReviews={loadReviews}
        />
      )}

      {!job && !running && (
        <section className="rounded-2xl border border-dashed border-black/10 bg-white/60 p-8 text-center">
          <p className="text-sm font-semibold text-[var(--color-custom-dark-blue)]">
            Belum ada hasil
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[var(--color-custom-dark-blue)]/60">
            Tentukan lokasi acuan (misal “Tebet Jakarta”, atau tempel URL Google Maps),
            atur radius, lalu klik <strong>Cari Kosan</strong>.
          </p>
        </section>
      )}
    </div>
  );
}
