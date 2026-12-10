/**
 * Phase 2 pipeline: parallel contact/profile enrichment with worker pool and tab recycling.
 */
import { sleep, withTimeout } from "./constants.mjs";
import { applyDetails, PIPELINE_PHASE, serializeItem } from "./item-model.mjs";
import { createPage, isLowMemoryMode, readPlaceDetails } from "./scraper.mjs";

/**
 * Enrich listings (phone, WhatsApp, website, rating, address, etc.) across parallel tabs.
 */
export async function enrichItems({
  browser,
  items,
  limit = 10000,
  concurrency = 3,
  onProgress = () => {},
  signal = null,
}) {
  const queue = items
    .slice(0, limit)
    .filter((item) => !(item.enriched && item.waChecked));
  const total = queue.length;
  let done = 0;
  let found = 0;

  if (total === 0 || signal?.aborted) {
    if (!signal?.aborted) {
      onProgress({
        phase: PIPELINE_PHASE.DONE,
        message: "Selesai",
        done,
        total,
        found,
      });
    }
    return items;
  }

  const workerCount = Math.max(1, Math.min(concurrency, total || 1));
  const recycleEvery = isLowMemoryMode() ? 8 : 0;

  const recyclePage = async (currentPage) => {
    await withTimeout(currentPage.close(), 5000, null).catch(() => {});
    if (signal?.aborted) return null;
    return createPage(browser);
  };

  const runWorker = async () => {
    let page = await createPage(browser);
    let handledOnPage = 0;
    try {
      while (queue.length > 0 && !signal?.aborted) {
        const item = queue.shift();
        if (!item) break;

        if (recycleEvery > 0 && handledOnPage >= recycleEvery) {
          page = await recyclePage(page);
          if (!page) break;
          handledOnPage = 0;
        }

        const details = await withTimeout(
          readPlaceDetails(page, item.url),
          30000,
          null,
        );
        if (signal?.aborted) break;

        if (!details) {
          page = await recyclePage(page);
          if (!page) break;
          handledOnPage = 0;
        } else {
          applyDetails(item, details);
          if (details.phone || details.whatsapp) found += 1;
          handledOnPage += 1;
        }

        done += 1;
        onProgress({
          phase: PIPELINE_PHASE.ENRICH,
          message: item.name,
          done,
          total,
          found,
          item: serializeItem(item),
        });
        if (!signal?.aborted) {
          await sleep(120, signal);
        }
      }
    } finally {
      if (page) {
        await withTimeout(page.close(), 5000, null).catch(() => {});
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  if (!signal?.aborted) {
    onProgress({
      phase: PIPELINE_PHASE.DONE,
      message: "Selesai",
      done,
      total,
      found,
    });
  }
  return items;
}
