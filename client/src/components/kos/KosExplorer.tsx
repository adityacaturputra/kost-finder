"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_ORIGIN,
  EXPORT_FORMAT,
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  UI_PRESET_QUERIES,
  type ExportFormat,
  type KosOrigin,
  type KosProviderId,
} from "@kost-finder/shared";
import { ServerWakingError, downloadKosExport, geocodeOrigin } from "@/lib/kos/api";
import { DEFAULT_SELECTED_QUERIES, RADIUS_LIMITS } from "@/lib/kos/constants";
import { DEMO_ORIGIN, makeDemoJob } from "@/lib/kos/demo";
import {
  PDF_LAYOUT,
  downloadKosPdf,
  type PdfLayout,
} from "@/lib/kos/export-pdf";
import {
  hydrateJobFromHistory,
  type SavedSearchEntry,
} from "@/lib/kos/search-history-storage";
import { useKosFilters } from "@/lib/kos/use-kos-filters";
import { useKosJob } from "@/lib/kos/use-kos-job";
import { useKosReviews } from "@/lib/kos/use-kos-reviews";
import { useSearchHistory } from "@/lib/kos/use-search-history";
import {
  mergeProvidersInfo,
  useNextProviders,
} from "@/lib/kos/use-next-providers";
import { SERVER_STATUS } from "@/lib/kos/server-status";
import { useServerStatus } from "@/lib/kos/use-server-status";
import JobProgress from "./JobProgress";
import KosResultsLayout from "./KosResultsLayout";
import ResultToolbar from "./ResultToolbar";
import SearchForm from "./SearchForm";
import SearchHistoryPanel from "./SearchHistoryPanel";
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
  const [manualProvider, setManualProvider] = useState<KosProviderId | null>(null);
  const [wideSearch, setWideSearch] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exportingPdfLayout, setExportingPdfLayout] = useState<PdfLayout | null>(
    null,
  );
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
    loadJob,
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

  const nextGmaps = useNextProviders({ enabled: !demo });
  const providersInfo = useMemo(
    () => mergeProvidersInfo(nextGmaps, backendHealth?.providers),
    [nextGmaps, backendHealth?.providers],
  );
  const activeProvider: KosProviderId = useMemo(() => {
    if (manualProvider) {
      const descriptor = providersInfo?.providers[manualProvider];
      if (!descriptor || descriptor.available) return manualProvider;
    }
    return providersInfo?.defaultProvider ?? KOS_PROVIDER.SCRAPER;
  }, [manualProvider, providersInfo]);
  const activeRuntime =
    providersInfo?.providers[activeProvider]?.runtime ?? KOS_PROVIDER_RUNTIME.SERVER;
  const reviewProvider = job?.provider ?? activeProvider;
  const reviewRuntime =
    providersInfo?.providers[reviewProvider]?.runtime ?? KOS_PROVIDER_RUNTIME.SERVER;

  const {
    reviewCache,
    loadingReviews,
    loadReviews,
    resetReviews,
    hydrateReviews,
  } = useKosReviews({
    isDemo: demo,
    provider: reviewProvider,
    runtime: reviewRuntime,
    onError: setError,
  });

  const {
    entries: historyEntries,
    autoSave: historyAutoSave,
    isCurrentJobSaved,
    saveCurrentJob,
    removeEntry: removeHistoryEntry,
    clearHistory,
    toggleAutoSave: toggleHistoryAutoSave,
    markJobLoadedFromHistory,
  } = useSearchHistory({ enabled: !demo, job, reviewCache });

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
      const resolved = await geocodeOrigin(
        originQuery,
        { provider: activeProvider, runtime: activeRuntime },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (activeRuntime !== KOS_PROVIDER_RUNTIME.NEXTJS) markOnline();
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
  }, [originQuery, activeProvider, activeRuntime, markOnline, markWaking, setError]);

  const toggleQuery = useCallback((query: string) => {
    setSelectedQueries((current) =>
      current.includes(query)
        ? current.filter((item) => item !== query)
        : [...current, query],
    );
  }, []);

  const handleLoadReviewsViaScraper = useCallback(
    (item: Parameters<typeof loadReviews>[0]) => {
      void loadReviews(item, {
        provider: KOS_PROVIDER.SCRAPER,
        runtime: KOS_PROVIDER_RUNTIME.SERVER,
      });
    },
    [loadReviews],
  );

  const handleStartSearch = useCallback(() => {
    setSelectedId(null);
    resetReviews();
    void startSearch(
      origin,
      radius,
      selectedQueries,
      activeProvider,
      activeRuntime,
      wideSearch,
    );
  }, [
    origin,
    radius,
    resetReviews,
    selectedQueries,
    activeProvider,
    activeRuntime,
    wideSearch,
    startSearch,
  ]);

  const handleLoadHistory = useCallback(
    (entry: SavedSearchEntry) => {
      markJobLoadedFromHistory(entry.id);
      setSelectedId(null);
      setOrigin(entry.origin);
      setOriginQuery(entry.origin.label);
      setRadius(entry.maxDistance);
      if (entry.queries.length > 0) {
        setSelectedQueries([...entry.queries]);
      }
      hydrateReviews(entry.reviewCache);
      loadJob(hydrateJobFromHistory(entry));
    },
    [markJobLoadedFromHistory, hydrateReviews, loadJob],
  );

  const handleExportPdf = useCallback(
    async (layout: PdfLayout) => {
      if (!job || filters.visibleItems.length === 0) return;
      setExportingPdfLayout(layout);
      try {
        await downloadKosPdf({
          items: filters.visibleItems,
          totalCount: job.items.length,
          origin: job.origin,
          maxDistance: job.maxDistance,
          layout,
          filters: {
            text: filters.text,
            sort: filters.sort,
            onlyWhatsApp: filters.onlyWhatsApp,
            onlyPhone: filters.onlyPhone,
            minRating: filters.minRating,
          },
          reviewCache,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal membuat PDF");
      } finally {
        setExportingPdfLayout(null);
      }
    },
    [
      job,
      filters.visibleItems,
      filters.text,
      filters.sort,
      filters.onlyWhatsApp,
      filters.onlyPhone,
      filters.minRating,
      reviewCache,
      setError,
    ],
  );

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (!job || job.items.length === 0) return;
      if (format === EXPORT_FORMAT.PDF) {
        await handleExportPdf(PDF_LAYOUT.DESKTOP);
        return;
      }

      try {
        await downloadKosExport({
          items: job.items,
          origin: job.origin,
          maxDistance: job.maxDistance,
          format,
          preferLocal: activeRuntime === KOS_PROVIDER_RUNTIME.NEXTJS,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal export data");
      }
    },
    [job, handleExportPdf, activeRuntime, setError],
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
        provider={activeProvider}
        onProviderChange={setManualProvider}
        providersInfo={providersInfo}
        wideSearch={wideSearch}
        onWideSearchChange={setWideSearch}
        onSubmit={handleStartSearch}
        running={running}
        error={error}
      />

      {!demo && (
        <SearchHistoryPanel
          entries={historyEntries}
          activeJobId={job?.id ?? null}
          autoSave={historyAutoSave}
          canSaveCurrent={Boolean(job && !running && job.items.length > 0)}
          isCurrentJobSaved={isCurrentJobSaved}
          running={running}
          onSelect={handleLoadHistory}
          onSaveCurrent={saveCurrentJob}
          onRemove={removeHistoryEntry}
          onClearAll={clearHistory}
          onToggleAutoSave={toggleHistoryAutoSave}
        />
      )}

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
          onExportPdf={handleExportPdf}
          exportDisabled={items.length === 0}
          exportingPdfLayout={exportingPdfLayout}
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
          provider={reviewProvider}
          canFallbackToScraper={!demo && backendStatus === SERVER_STATUS.ONLINE}
          onLoadReviewsViaScraper={handleLoadReviewsViaScraper}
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
