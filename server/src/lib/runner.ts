/** Menjalankan job kos-finder: pencarian inkremental lalu pengayaan detail. */
import type { KosItem, KosJob, KosProgress } from "@kost-finder/shared";
import { createPage, enrichItems, searchKos, serializeItem } from "./core.js";
import { acquireBrowser, releaseBrowser } from "./browser.js";
import type { JobRunContext } from "./jobs.js";

function resolveEnrichConcurrency(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number(env.ENRICH_CONCURRENCY);
  if (!Number.isFinite(parsed)) return 3;
  return Math.min(6, Math.max(1, Math.floor(parsed)));
}

export const ENRICH_CONCURRENCY = resolveEnrichConcurrency();

function sanitizeProgress(raw: Record<string, unknown>): KosProgress {
  const progress: KosProgress = {
    phase: String(raw.phase ?? "search"),
    message: String(raw.message ?? ""),
  };
  if (typeof raw.done === "number") progress.done = raw.done;
  if (typeof raw.total === "number") progress.total = raw.total;
  if (typeof raw.found === "number") progress.found = raw.found;
  if (typeof raw.queryIndex === "number") progress.queryIndex = raw.queryIndex;
  if (typeof raw.queryTotal === "number") progress.queryTotal = raw.queryTotal;
  if (typeof raw.seen === "number") progress.seen = raw.seen;
  return progress;
}

export async function runKosJob(job: KosJob, ctx: JobRunContext): Promise<void> {
  if (ctx.signal.aborted) return;

  ctx.setStatus("searching", {
    phase: "search",
    message: "Membuka Google Maps…",
  });
  ctx.pushLog("Job dimulai");

  const browser = await acquireBrowser();
  if (ctx.signal.aborted) {
    releaseBrowser();
    return;
  }

  let page: Awaited<ReturnType<typeof createPage>> | null = null;

  try {
    page = await createPage(browser);

    // Fase 1 — pencarian (item langsung dikirim inkremental via onItem)
    const items = await searchKos({
      page,
      origin: job.origin,
      queries: job.queries,
      maxDistance: job.maxDistance,
      signal: ctx.signal,
      onItem: (item, mode) => {
        ctx.upsertItem(item, mode);
      },
      onProgress: (p) => {
        const progress = sanitizeProgress(p);
        ctx.setProgress(progress);
        if (p.queryIndex && p.message) {
          ctx.pushLog(String(p.message));
        }
      },
    });

    // Tutup tab pencarian SEBELUM Fase 2 membuka tab baru (hemat ~50% peak RAM).
    await page.close().catch(() => {});
    page = null;

    if (ctx.signal.aborted) return;

    // Pastikan semua item hasil fase 1 tersinkron (jika belum dikirim lewat onItem)
    const serialized = items
      .map((item) => serializeItem(item))
      .sort((a, b) => a.distance - b.distance);
    for (const item of serialized) {
      if (!job.items.some((existing) => existing.id === item.id)) {
        ctx.upsertItem(item, "found");
      }
    }

    ctx.pushLog(`Pencarian selesai: ${serialized.length} kosan`);

    if (serialized.length === 0) {
      return;
    }

    // Fase 2 — pengayaan detail satu per satu (kirim delta item + progress)
    ctx.setStatus("enriching", {
      phase: "enrich",
      message: "Mengambil detail kontak…",
      done: 0,
      total: serialized.length,
      found: 0,
    });

    await enrichItems({
      browser,
      items,
      concurrency: resolveEnrichConcurrency(),
      signal: ctx.signal,
      onProgress: (p) => {
        if (ctx.signal.aborted) return;
        const progress = sanitizeProgress(p);
        ctx.setProgress(progress);
        if (p.item) {
          ctx.upsertItem(p.item as KosItem, "updated");
        }
        const done = Number(p.done ?? 0);
        const total = Number(p.total ?? 0);
        if (done > 0 && total > 0 && done % 25 === 0) {
          ctx.pushLog(`Detail ${done}/${total}`);
        }
      },
    });
  } finally {
    await page?.close().catch(() => {});
    releaseBrowser();
  }
}
