/** Run a kos-finder job: incremental search phase followed by detail enrichment. */
import {
  KOS_JOB_STATUS,
  KOS_SSE_ITEM_MODE,
  type KosItem,
  type KosJob,
  type KosProgress,
} from "@kost-finder/shared";
import { acquireBrowser, releaseBrowser } from "./browser.js";
import { createPage, enrichItems, searchKos, serializeItem } from "./core.js";
import { parseEnvInt } from "./env.js";
import type { JobRunContext } from "./jobs.js";

const RUNNER_PHASE = {
  SEARCH: "search",
  ENRICH: "enrich",
} as const;

function resolveEnrichConcurrency(env: NodeJS.ProcessEnv = process.env): number {
  return parseEnvInt(env.ENRICH_CONCURRENCY, 3, 1, 6);
}

function isKosItemLike(value: unknown): value is KosItem {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.name === "string";
}

function sanitizeProgress(raw: Record<string, unknown>): KosProgress {
  const progress: KosProgress = {
    phase: String(raw.phase ?? RUNNER_PHASE.SEARCH),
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

  ctx.setStatus(KOS_JOB_STATUS.SEARCHING, {
    phase: RUNNER_PHASE.SEARCH,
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

    // Phase 1 — search (items are streamed incrementally via onItem)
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
        ctx.setProgress(sanitizeProgress(p));
        if (p.queryIndex && p.message) {
          ctx.pushLog(String(p.message));
        }
      },
    });

    // Close the search tab BEFORE Phase 2 opens new tabs (saves ~50% peak RAM).
    await page.close().catch(() => {});
    page = null;

    if (ctx.signal.aborted) return;

    const serialized = items
      .map((item) => serializeItem(item))
      .sort((a, b) => a.distance - b.distance);
    for (const item of serialized) {
      if (!job.items.some((existing) => existing.id === item.id)) {
        ctx.upsertItem(item, KOS_SSE_ITEM_MODE.FOUND);
      }
    }

    ctx.pushLog(`Pencarian selesai: ${serialized.length} kosan`);
    if (serialized.length === 0) return;

    // Phase 2 — detail enrichment one by one (emit item deltas + progress)
    ctx.setStatus(KOS_JOB_STATUS.ENRICHING, {
      phase: RUNNER_PHASE.ENRICH,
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
        ctx.setProgress(sanitizeProgress(p));
        if (isKosItemLike(p.item)) {
          ctx.upsertItem(p.item, KOS_SSE_ITEM_MODE.UPDATED);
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
