/**
 * High-level scraping pipeline: search -> filter -> detail enrichment.
 * Shared by the CLI and Express server so both behave identically.
 */
import { GoogleMapsBlockedError } from "./browser-launch.mjs";
import { bboxAround, sleep } from "./constants.mjs";
import { enrichItems } from "./enrich.mjs";
import { cleanName, coordsFromUrl, looksLikeKos, placeKey } from "./extract.mjs";
import { haversineMeters, inBbox } from "./geo.mjs";
import {
  applyDetails,
  createKosItem,
  ITEM_MODE,
  mergeCardIntoItem,
  PIPELINE_PHASE,
  serializeItem,
  whatsappLink,
} from "./item-model.mjs";
import { collectFromQuery } from "./scraper.mjs";

export { applyDetails, enrichItems, serializeItem, whatsappLink };

/**
 * Phase 1 — search kos listings across multiple keywords.
 * Supports incremental `onItem(serializedItem, mode)` callbacks and cancellation via `signal`.
 * @returns {Promise<Array<object>>} filtered items sorted by ascending distance
 */
export async function searchKos({
  page,
  origin,
  queries,
  zoom = 15,
  maxDistance = 5000,
  includeNonKos = false,
  bbox = null,
  onProgress = () => {},
  onItem = null,
  signal = null,
}) {
  const collected = new Map();
  const matchedIds = new Set();
  const limitBBox = bbox ?? bboxAround(origin.lat, origin.lng, maxDistance);

  const passesFilter = (item) =>
    (includeNonKos || looksLikeKos(item)) &&
    item.distance <= maxDistance &&
    inBbox(item.lat, item.lng, limitBBox);

  const ingestCards = (cards) => {
    for (const card of cards) {
      const name = cleanName(card.name);
      if (!name) continue;
      const coords = coordsFromUrl(card.url);
      if (!coords) continue;

      const key = placeKey(card.url);
      const distance = haversineMeters(
        origin.lat,
        origin.lng,
        coords.lat,
        coords.lng,
      );

      const existing = collected.get(key);
      if (existing) {
        const changed = mergeCardIntoItem(existing, card);
        if (changed && typeof onItem === "function" && passesFilter(existing)) {
          const mode = matchedIds.has(key) ? ITEM_MODE.UPDATED : ITEM_MODE.FOUND;
          matchedIds.add(key);
          onItem(serializeItem(existing), mode);
        }
        continue;
      }

      const item = createKosItem(card, coords, distance);
      collected.set(key, item);
      if (passesFilter(item)) {
        matchedIds.add(key);
        if (typeof onItem === "function") {
          onItem(serializeItem(item), ITEM_MODE.FOUND);
        }
      }
    }
  };

  for (let i = 0; i < queries.length; i += 1) {
    if (signal?.aborted) break;

    const query = queries[i];
    const progressBase = {
      phase: PIPELINE_PHASE.SEARCH,
      queryIndex: i + 1,
      queryTotal: queries.length,
    };

    onProgress({
      ...progressBase,
      message: `Mencari "${query}"`,
      seen: matchedIds.size,
    });

    let cards = [];
    try {
      cards = await collectFromQuery(page, query, origin, zoom, {
        onCards: ingestCards,
        signal,
      });

      // Google occasionally returns an empty/throttled feed — retry once.
      if (cards.length === 0 && !signal?.aborted) {
        onProgress({
          ...progressBase,
          message: `Tidak ada hasil untuk "${query}", mencoba ulang…`,
          seen: matchedIds.size,
        });
        await sleep(6000, signal);
        if (!signal?.aborted) {
          cards = await collectFromQuery(page, query, origin, zoom, {
            onCards: ingestCards,
            signal,
          });
        }
      }
    } catch (error) {
      if (signal?.aborted) break;
      if (error instanceof GoogleMapsBlockedError) {
        throw error;
      }
      onProgress({
        ...progressBase,
        message: `Gagal mencari "${query}": ${error.message}`,
        seen: matchedIds.size,
      });
      continue;
    }

    if (signal?.aborted) break;
    ingestCards(cards);

    onProgress({
      ...progressBase,
      message: `"${query}" → ${cards.length} kartu`,
      seen: matchedIds.size,
    });
    if (i < queries.length - 1 && !signal?.aborted) {
      await sleep(1200, signal);
    }
  }

  const items = [...collected.values()]
    .filter(passesFilter)
    .sort((a, b) => a.distance - b.distance);

  if (!signal?.aborted) {
    onProgress({
      phase: PIPELINE_PHASE.SEARCH_DONE,
      message: `${items.length} kosan lolos filter`,
      total: items.length,
      seen: items.length,
    });
  }

  return items;
}
