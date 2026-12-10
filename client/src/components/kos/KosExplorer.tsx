"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_ORIGIN,
  UI_PRESET_QUERIES,
  applyKosSseEvent,
  isTerminalJobStatus,
  type KosItem,
  type KosJob,
  type KosOrigin,
  type KosReview,
  type KosSseCancelledPayload,
  type KosSseDonePayload,
  type KosSseErrorPayload,
  type KosSseItemPayload,
  type KosSseLogPayload,
  type KosSseProgressPayload,
  type KosSseSnapshotPayload,
  type KosSseStatusPayload,
} from "@kost-finder/shared";
import { buildBackendApiUrl } from "@/lib/backend-url";
import SearchForm from "./SearchForm";
import JobProgress, { type StreamConnectionState } from "./JobProgress";
import ResultToolbar, { type SortKey } from "./ResultToolbar";
import KosCard from "./KosCard";
import KosDetailPanel from "./KosDetailPanel";
import ServerStatusBadge from "./ServerStatusBadge";
import { DEMO_ORIGIN, makeDemoJob } from "@/lib/kos/demo";
import {
  isWakeableHttpStatus,
  useServerStatus,
} from "@/lib/kos/use-server-status";

const MAX_SSE_RETRIES = 5;

export default function KosExplorer({ demo = false }: { demo?: boolean }) {
  const [originQuery, setOriginQuery] = useState(
    demo ? "Demo (data contoh)" : "XL Center Jakarta",
  );
  const [origin, setOrigin] = useState<KosOrigin | null>(
    demo ? DEMO_ORIGIN : DEFAULT_ORIGIN,
  );
  const [resolving, setResolving] = useState(false);
  const [radius, setRadius] = useState(demo ? 3000 : 5000);
  const [selectedQueries, setSelectedQueries] = useState<string[]>([
    "kos",
    "kost",
    "kos putri",
    "kos putra",
  ]);

  const [job, setJob] = useState<KosJob | null>(demo ? makeDemoJob() : null);
  const [streamJobId, setStreamJobId] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<StreamConnectionState>("idle");
  const [running, setRunning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("distance");
  const [text, setText] = useState("");
  const [onlyWhatsApp, setOnlyWhatsApp] = useState(false);
  const [onlyPhone, setOnlyPhone] = useState(false);
  const [minRating, setMinRating] = useState(0);

  const [reviewCache, setReviewCache] = useState<Record<string, KosReview[] | null>>({});
  const [loadingReviews, setLoadingReviews] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const detailCardRef = useRef<HTMLDivElement | null>(null);
  const isDemo = demo;

  const {
    status: backendStatus,
    attempt: backendAttempt,
    health: backendHealth,
    wakeUp: wakeBackend,
    markOnline,
    markWaking,
  } = useServerStatus({
    enabled: !isDemo,
    paused: running,
  });

  // Streaming progres & hasil kosan secara inkremental lewat SSE
  useEffect(() => {
    if (!streamJobId) return;

    const streamUrl = buildBackendApiUrl(`/api/kos/jobs/${streamJobId}/stream`);
    const es = new EventSource(streamUrl);
    eventSourceRef.current = es;

    let closed = false;
    let retryCount = 0;

    const closeStream = (nextState: StreamConnectionState = "closed") => {
      if (closed) return;
      closed = true;
      es.close();
      if (eventSourceRef.current === es) {
        eventSourceRef.current = null;
      }
      setStreamState(nextState);
    };

    const parseJson = <T,>(raw: string): T | null => {
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    };

    es.onopen = () => {
      if (closed) return;
      retryCount = 0;
      setStreamState("connected");
    };

    es.addEventListener("snapshot", (event) => {
      if (closed) return;
      const data = parseJson<KosSseSnapshotPayload>((event as MessageEvent).data);
      if (!data?.job) return;
      setJob((current) => applyKosSseEvent(current, { event: "snapshot", data }));
      if (isTerminalJobStatus(data.job.status)) {
        if (data.job.status === "error" && data.job.error) {
          setError(data.job.error);
        }
        closeStream("closed");
        setRunning(false);
        setCancelling(false);
        setStreamJobId(null);
      }
    });

    es.addEventListener("status", (event) => {
      if (closed) return;
      const data = parseJson<KosSseStatusPayload>((event as MessageEvent).data);
      if (!data) return;
      setJob((current) => applyKosSseEvent(current, { event: "status", data }));
    });

    es.addEventListener("progress", (event) => {
      if (closed) return;
      const data = parseJson<KosSseProgressPayload>((event as MessageEvent).data);
      if (!data) return;
      setJob((current) => applyKosSseEvent(current, { event: "progress", data }));
    });

    es.addEventListener("item", (event) => {
      if (closed) return;
      const data = parseJson<KosSseItemPayload>((event as MessageEvent).data);
      if (!data?.item) return;
      setJob((current) => applyKosSseEvent(current, { event: "item", data }));
    });

    es.addEventListener("log", (event) => {
      if (closed) return;
      const data = parseJson<KosSseLogPayload>((event as MessageEvent).data);
      if (!data) return;
      setJob((current) => applyKosSseEvent(current, { event: "log", data }));
    });

    es.addEventListener("done", (event) => {
      if (closed) return;
      const data = parseJson<KosSseDonePayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) => applyKosSseEvent(current, { event: "done", data }));
      }
      closeStream("closed");
      setRunning(false);
      setCancelling(false);
      setStreamJobId(null);
    });

    es.addEventListener("job_error", (event) => {
      if (closed) return;
      const data = parseJson<KosSseErrorPayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) => applyKosSseEvent(current, { event: "job_error", data }));
        setError(data.error);
      }
      closeStream("closed");
      setRunning(false);
      setCancelling(false);
      setStreamJobId(null);
    });

    es.addEventListener("cancelled", (event) => {
      if (closed) return;
      const data = parseJson<KosSseCancelledPayload>((event as MessageEvent).data);
      if (data) {
        setJob((current) => applyKosSseEvent(current, { event: "cancelled", data }));
      }
      closeStream("closed");
      setRunning(false);
      setCancelling(false);
      setStreamJobId(null);
    });

    es.onerror = () => {
      if (closed) return;
      retryCount += 1;

      if (es.readyState === EventSource.CLOSED || retryCount > MAX_SSE_RETRIES) {
        closeStream("closed");
        void (async () => {
          try {
            const response = await fetch(
              buildBackendApiUrl(`/api/kos/jobs/${streamJobId}`),
              { cache: "no-store" },
            );
            const data = await response.json().catch(() => null);
            if (response.ok && data?.success && data.job) {
              setJob(data.job as KosJob);
              if (data.job.status === "error" && data.job.error) {
                setError(data.job.error);
              }
            } else {
              const message =
                data?.error ??
                "Koneksi streaming ke server terputus. Pastikan server berjalan.";
              setError(message);
              markWaking();
              setJob((current) =>
                current && !isTerminalJobStatus(current.status)
                  ? {
                      ...current,
                      status: "error",
                      error: message,
                      finishedAt: Date.now(),
                      progress: {
                        ...current.progress,
                        phase: "error",
                        message:
                          current.items.length > 0
                            ? "Koneksi terputus (hasil parsial tetap tersimpan di bawah)"
                            : "Koneksi ke server terputus",
                      },
                    }
                  : current,
              );
            }
          } catch {
            const message =
              "Koneksi streaming ke server terputus. Pastikan server berjalan.";
            setError(message);
            markWaking();
            setJob((current) =>
              current && !isTerminalJobStatus(current.status)
                ? {
                    ...current,
                    status: "error",
                    error: message,
                    finishedAt: Date.now(),
                    progress: {
                      ...current.progress,
                      phase: "error",
                      message:
                        current.items.length > 0
                          ? "Koneksi terputus (hasil parsial tetap tersimpan di bawah)"
                          : "Koneksi ke server terputus",
                    },
                  }
                : current,
            );
          } finally {
            setRunning(false);
            setCancelling(false);
            setStreamJobId(null);
          }
        })();
        return;
      }

      setStreamState("reconnecting");
    };

    return () => {
      closeStream("closed");
    };
  }, [streamJobId, markWaking]);

  const resolveOrigin = useCallback(async () => {
    if (!originQuery.trim()) return;
    setResolving(true);
    setError(null);
    try {
      const response = await fetch(buildBackendApiUrl("/api/kos/geocode"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: originQuery }),
      });
      if (isWakeableHttpStatus(response.status)) {
        markWaking();
        throw new Error(
          "Server sedang menyala (cold start). Tunggu indikator berubah hijau lalu coba lagi.",
        );
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error ?? "Lokasi tidak ditemukan");
      }
      markOnline();
      setOrigin(data.origin as KosOrigin);
    } catch (err) {
      if (err instanceof TypeError) {
        markWaking();
        setError(
          "Server belum merespons dan sedang dicoba nyalakan. Tunggu indikator berubah hijau.",
        );
      } else {
        setError(err instanceof Error ? err.message : "Gagal mencari lokasi");
      }
    } finally {
      setResolving(false);
    }
  }, [originQuery, markOnline, markWaking]);

  const toggleQuery = useCallback((query: string) => {
    setSelectedQueries((current) =>
      current.includes(query)
        ? current.filter((item) => item !== query)
        : [...current, query],
    );
  }, []);

  const startSearch = useCallback(async () => {
    if (!origin) return;
    setError(null);
    setRunning(true);
    setCancelling(false);
    setSelectedId(null);
    setReviewCache({});
    setStreamJobId(null);
    setStreamState("connecting");
    setJob(null);

    try {
      const response = await fetch(buildBackendApiUrl("/api/kos/jobs"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          maxDistance: radius,
          queries: selectedQueries,
        }),
      });
      if (isWakeableHttpStatus(response.status)) {
        markWaking();
        throw new Error(
          "Server sedang menyala (cold start). Tunggu indikator berubah hijau lalu coba lagi.",
        );
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error ?? "Gagal membuat job");
      }
      markOnline();

      const initialJob: KosJob = (data.job as KosJob | undefined) ?? {
        id: data.id,
        createdAt: Date.now(),
        status: "queued",
        origin,
        maxDistance: radius,
        queries: selectedQueries,
        progress: { phase: "queued", message: "Menunggu antrean" },
        items: [],
        log: [],
      };

      setJob(initialJob);
      setStreamJobId(initialJob.id);
    } catch (err) {
      if (err instanceof TypeError) {
        markWaking();
        setError(
          "Server belum merespons dan sedang dicoba nyalakan. Tunggu indikator berubah hijau.",
        );
      } else {
        setError(err instanceof Error ? err.message : "Gagal memulai pencarian");
      }
      setStreamState("idle");
      setRunning(false);
    }
  }, [origin, radius, selectedQueries, markOnline, markWaking]);

  const cancelSearch = useCallback(async () => {
    if (!job || isTerminalJobStatus(job.status)) return;
    setCancelling(true);
    try {
      const response = await fetch(
        buildBackendApiUrl(`/api/kos/jobs/${job.id}`),
        { method: "DELETE" },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "Gagal membatalkan pencarian");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membatalkan pencarian");
      setCancelling(false);
    }
  }, [job]);

  const loadReviews = useCallback(
    async (item: KosItem) => {
      setLoadingReviews(true);

      if (isDemo) {
        setReviewCache((current) => ({
          ...current,
          [item.id]: [
            {
              author: "Salim Idrus",
              rating: 5,
              date: "4 bulan lalu",
              meta: "Local Guide · 60 ulasan",
              text: "Kos bersih, air lancar, dan lokasi dekat dengan kantor. Penjaga kosnya ramah.",
            },
            {
              author: "Carene Miltea",
              rating: 4,
              date: "2 bulan lalu",
              meta: "2 ulasan",
              text: "Kamar nyaman dan wangi. Parkir motor agak sempit saat malam.",
            },
          ],
        }));
        setLoadingReviews(false);
        return;
      }

      try {
        const response = await fetch(buildBackendApiUrl("/api/kos/detail"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: item.url, limit: 10 }),
        });
        const data = await response.json();
        if (response.ok && data.success) {
          setReviewCache((current) => ({
            ...current,
            [item.id]: (data.reviews?.reviews ?? []) as KosReview[],
          }));
        } else {
          setError(data.error ?? "Gagal memuat ulasan");
        }
      } catch {
        setError("Gagal memuat ulasan");
      } finally {
        setLoadingReviews(false);
      }
    },
    [isDemo],
  );

  const exportData = useCallback(
    async (format: "md" | "json") => {
      if (!job || job.items.length === 0) return;
      try {
        const response = await fetch(buildBackendApiUrl("/api/kos/export"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: job.items,
            origin: job.origin,
            maxDistance: job.maxDistance,
            format,
          }),
        });
        if (!response.ok) throw new Error("Gagal export");
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const disposition = response.headers.get("Content-Disposition") ?? "";
        const filename =
          disposition.match(/filename="(.+)"/)?.[1] ?? `kos-list.${format}`;
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
      } catch {
        setError("Gagal export data");
      }
    },
    [job],
  );

  const items = useMemo(() => job?.items ?? [], [job]);

  const selectItem = useCallback((id: string) => {
    setSelectedId(id);
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      window.requestAnimationFrame(() => {
        const panel = detailCardRef.current;
        if (!panel) return;
        const rect = panel.getBoundingClientRect();
        const navClearance = 80; // 56px fixed navbar + 24px breathing room
        const isFullyVisibleBelowNavbar =
          rect.top >= navClearance - 4 && rect.bottom <= window.innerHeight;
        if (!isFullyVisibleBelowNavbar) {
          document
            .getElementById("kos-detail-panel")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }
  }, []);

  const visibleItems = useMemo(() => {
    const keyword = text.trim().toLowerCase();
    return items
      .filter((item) => {
        if (onlyWhatsApp && !item.whatsappLink) return false;
        if (onlyPhone && !item.phone) return false;
        if (minRating > 0 && (item.rating ?? 0) < minRating) return false;
        if (keyword) {
          const haystack = `${item.name} ${item.address ?? ""} ${
            item.category ?? ""
          }`.toLowerCase();
          if (!haystack.includes(keyword)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sort === "rating") {
          return (b.rating ?? 0) - (a.rating ?? 0) || a.distance - b.distance;
        }
        if (sort === "reviews") {
          return (
            (b.reviewCount ?? 0) - (a.reviewCount ?? 0) || a.distance - b.distance
          );
        }
        return a.distance - b.distance;
      });
  }, [items, text, onlyWhatsApp, onlyPhone, minRating, sort]);

  const selected = useMemo(
    () => items.find((item) => item.id === selectedId) ?? null,
    [items, selectedId],
  );

  const stats = useMemo(() => {
    const withPhone = items.filter((item) => item.phone).length;
    const withWa = items.filter((item) => item.whatsappLink).length;
    const rated = items.filter((item) => item.rating);
    const avg =
      rated.length > 0
        ? rated.reduce((sum, item) => sum + (item.rating ?? 0), 0) / rated.length
        : null;
    return { withPhone, withWa, avg };
  }, [items]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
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
            demo={isDemo}
          />
        </div>
      </header>

      {isDemo && (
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
        onSubmit={startSearch}
        running={running}
        error={error}
      />

      {job && (
        <JobProgress
          job={job}
          streamState={streamState}
          onCancel={!isDemo ? cancelSearch : undefined}
          cancelling={cancelling}
        />
      )}

      {items.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            { label: "Kosan ditemukan", value: items.length },
            { label: "Ada telepon", value: stats.withPhone },
            { label: "Ada WhatsApp", value: stats.withWa },
            {
              label: "Rata-rata rating",
              value: stats.avg ? stats.avg.toFixed(1).replace(".", ",") : "—",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm"
            >
              <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--color-custom-dark-blue)]/50">
                {stat.label}
              </p>
              <p className="mt-1 text-2xl font-bold text-[var(--color-custom-dark-blue)]">
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <ResultToolbar
          count={visibleItems.length}
          text={text}
          setText={setText}
          sort={sort}
          setSort={setSort}
          onlyWhatsApp={onlyWhatsApp}
          setOnlyWhatsApp={setOnlyWhatsApp}
          onlyPhone={onlyPhone}
          setOnlyPhone={setOnlyPhone}
          minRating={minRating}
          setMinRating={setMinRating}
          onExport={exportData}
          exportDisabled={items.length === 0}
        />
      )}

      {(items.length > 0 || running) && (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]">
          <ul className="min-w-0 space-y-2.5">
            {visibleItems.map((item) => (
              <KosCard
                key={item.id}
                item={item}
                active={item.id === selectedId}
                onSelect={() => selectItem(item.id)}
                streaming={running}
              />
            ))}

            {visibleItems.length === 0 && !running && (
              <li className="rounded-2xl border border-dashed border-black/10 bg-white/60 p-8 text-center text-sm text-[var(--color-custom-dark-blue)]/60">
                Tidak ada kosan yang cocok dengan filter.
              </li>
            )}
          </ul>

          <aside className="hidden scroll-mt-20 lg:block" id="kos-detail-panel">
            <div
              ref={detailCardRef}
              className="sticky top-20 flex max-h-[calc(100vh-6.5rem)] flex-col overflow-hidden rounded-2xl border border-black/5 bg-white shadow-sm"
            >
              {selected ? (
                <KosDetailPanel
                  item={selected}
                  reviews={reviewCache[selected.id] ?? null}
                  loadingReviews={loadingReviews}
                  onLoadReviews={() => loadReviews(selected)}
                />
              ) : (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-2 p-8 text-center">
                  <span className="text-3xl">🏠</span>
                  <p className="text-sm font-semibold text-[var(--color-custom-dark-blue)]">
                    Pilih salah satu kosan
                  </p>
                  <p className="text-xs text-[var(--color-custom-dark-blue)]/60">
                    Detail lengkap, kontak, dan ulasan tampil di sini.
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup detail"
            onClick={() => setSelectedId(null)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="absolute inset-x-0 bottom-0 top-16 flex flex-col overflow-hidden rounded-t-3xl bg-[var(--color-custom-bg)] shadow-2xl">
            <KosDetailPanel
              item={selected}
              reviews={reviewCache[selected.id] ?? null}
              loadingReviews={loadingReviews}
              onLoadReviews={() => loadReviews(selected)}
              onClose={() => setSelectedId(null)}
            />
          </div>
        </div>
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
