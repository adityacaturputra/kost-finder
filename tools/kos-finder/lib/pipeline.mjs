/**
 * Pipeline tingkat tinggi: pencarian → filter → pengayaan detail.
 * Dipakai oleh CLI dan webapp supaya perilakunya identik.
 */
import { createPage, collectFromQuery, readPlaceDetails } from "./scraper.mjs";
import { haversineMeters, inBbox } from "./geo.mjs";
import {
  looksLikeKos,
  placeKey,
  cleanName,
  coordsFromUrl,
  toWhatsApp,
  formatAddress,
} from "./extract.mjs";
import { bboxAround, sleep, withTimeout } from "./constants.mjs";

/** Bentuk item standar yang dipakai CLI & webapp. */
function emptyItem(card, coords, distance) {
  return {
    id: placeKey(card.url),
    name: cleanName(card.name),
    url: card.url,
    lat: coords.lat,
    lng: coords.lng,
    distance,
    category: card.category ?? null,
    phone: card.phone ?? null,
    whatsapp: null,
    website: null,
    address: card.address ?? null,
    rating: card.rating ?? null,
    reviewCount: card.reviewCount ?? null,
    priceRange: null,
    plusCode: null,
    hours: null,
    photoCount: null,
    reviews: null,
    enriched: false,
    waChecked: false,
  };
}

/** Gabungkan hasil detail ke item (tanpa menimpa data yang sudah ada). */
export function applyDetails(item, details) {
  if (!details) return item;
  item.phone = item.phone ?? details.phone ?? null;
  item.address = item.address ?? details.address ?? null;
  item.whatsapp = item.whatsapp ?? details.whatsapp ?? null;
  item.website = item.website ?? details.website ?? null;
  item.rating = item.rating ?? details.rating ?? null;
  item.reviewCount = item.reviewCount ?? details.reviewCount ?? null;
  item.category = item.category ?? details.category ?? null;
  item.priceRange = item.priceRange ?? details.priceRange ?? null;
  item.plusCode = item.plusCode ?? details.plusCode ?? null;
  item.hours = item.hours ?? details.hours ?? null;
  item.photoCount = item.photoCount ?? details.photoCount ?? null;
  item.enriched = true;
  item.waChecked = Boolean(details.waChecked);
  return item;
}

/** Link WhatsApp efektif: link asli Google Maps, atau turunan nomor seluler. */
export function whatsappLink(item) {
  if (item.whatsapp) return item.whatsapp;
  const num = toWhatsApp(item.phone);
  return num ? `https://wa.me/${num}` : null;
}

/**
 * Fase 1 — cari kosan untuk beberapa kata kunci sekaligus.
 * Mendukung callback inkremental `onItem(serializedItem, mode)` dan pembatalan via `signal`.
 * @returns {Promise<Array<object>>} daftar item terfilter, urut jarak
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
        let changed = false;
        if (!existing.phone && card.phone) {
          existing.phone = card.phone;
          changed = true;
        }
        if (!existing.address && card.address) {
          existing.address = card.address;
          changed = true;
        }
        if (!existing.category && card.category) {
          existing.category = card.category;
          changed = true;
        }
        if (existing.rating == null && card.rating != null) {
          existing.rating = card.rating;
          changed = true;
        }
        if (existing.reviewCount == null && card.reviewCount != null) {
          existing.reviewCount = card.reviewCount;
          changed = true;
        }

        if (changed && typeof onItem === "function") {
          const isMatched = passesFilter(existing);
          if (isMatched) {
            const mode = matchedIds.has(key) ? "updated" : "found";
            matchedIds.add(key);
            onItem(serializeItem(existing), mode);
          }
        }
        continue;
      }

      const item = emptyItem(card, coords, distance);
      collected.set(key, item);
      if (passesFilter(item)) {
        matchedIds.add(key);
        if (typeof onItem === "function") {
          onItem(serializeItem(item), "found");
        }
      }
    }
  };

  for (let i = 0; i < queries.length; i += 1) {
    if (signal?.aborted) break;

    const query = queries[i];
    onProgress({
      phase: "search",
      message: `Mencari "${query}"`,
      queryIndex: i + 1,
      queryTotal: queries.length,
      seen: matchedIds.size,
    });

    let cards = [];
    try {
      cards = await collectFromQuery(page, query, origin, zoom, {
        onCards: ingestCards,
        signal,
      });

      // Google kadang membalas halaman kosong/limit sementara — coba sekali lagi.
      if (cards.length === 0 && !signal?.aborted) {
        onProgress({
          phase: "search",
          message: `Tidak ada hasil untuk "${query}", mencoba ulang…`,
          queryIndex: i + 1,
          queryTotal: queries.length,
          seen: matchedIds.size,
        });
        await sleep(6000);
        if (!signal?.aborted) {
          cards = await collectFromQuery(page, query, origin, zoom, {
            onCards: ingestCards,
            signal,
          });
        }
      }
    } catch (error) {
      if (signal?.aborted) break;
      onProgress({
        phase: "search",
        message: `Gagal mencari "${query}": ${error.message}`,
        queryIndex: i + 1,
        queryTotal: queries.length,
        seen: matchedIds.size,
      });
      continue;
    }

    if (signal?.aborted) break;
    ingestCards(cards);

    onProgress({
      phase: "search",
      message: `"${query}" → ${cards.length} kartu`,
      queryIndex: i + 1,
      queryTotal: queries.length,
      seen: matchedIds.size,
    });
    if (i < queries.length - 1 && !signal?.aborted) {
      await sleep(1200);
    }
  }

  const items = [...collected.values()]
    .filter(passesFilter)
    .sort((a, b) => a.distance - b.distance);

  if (!signal?.aborted) {
    onProgress({
      phase: "search-done",
      message: `${items.length} kosan lolos filter`,
      total: items.length,
      seen: items.length,
    });
  }

  return items;
}

/**
 * Fase 2 — lengkapi detail (telepon, WA, website, rating, alamat, dll).
 * Paralel dengan beberapa tab; progres dikirim lewat onProgress.
 */
export async function enrichItems({
  browser,
  items,
  limit = 10000,
  concurrency = 3,
  onProgress = () => {},
  signal = null,
}) {
  const queue = items.slice(0, limit).filter((item) => !(item.enriched && item.waChecked));
  const total = queue.length;
  let done = 0;
  let found = 0;

  if (total === 0 || signal?.aborted) {
    if (!signal?.aborted) {
      onProgress({ phase: "done", message: "Selesai", done, total, found });
    }
    return items;
  }

  const workerCount = Math.max(1, Math.min(concurrency, total || 1));
  const lowMemory =
    process.env.CHROME_LOW_MEMORY === "1" ||
    process.env.CHROME_LOW_MEMORY === "true";
  const recycleEvery = lowMemory ? 8 : 0;

  const runWorker = async () => {
    let page = await createPage(browser);
    let handledOnPage = 0;
    try {
      while (queue.length > 0 && !signal?.aborted) {
        const item = queue.shift();
        if (!item) break;

        if (recycleEvery > 0 && handledOnPage >= recycleEvery) {
          await withTimeout(page.close(), 5000, null).catch(() => {});
          if (signal?.aborted) break;
          page = await createPage(browser);
          handledOnPage = 0;
        }

        const details = await withTimeout(
          readPlaceDetails(page, item.url),
          30000,
          null,
        );

        if (signal?.aborted) break;

        if (!details) {
          await withTimeout(page.close(), 5000, null).catch(() => {});
          if (signal?.aborted) break;
          page = await createPage(browser);
          handledOnPage = 0;
        } else {
          applyDetails(item, details);
          if (details.phone || details.whatsapp) found += 1;
          handledOnPage += 1;
        }

        done += 1;
        onProgress({
          phase: "enrich",
          message: item.name,
          done,
          total,
          found,
          item: serializeItem(item),
        });
        if (!signal?.aborted) {
          await sleep(120);
        }
      }
    } finally {
      await withTimeout(page.close(), 5000, null).catch(() => {});
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  if (!signal?.aborted) {
    onProgress({ phase: "done", message: "Selesai", done, total, found });
  }
  return items;
}

/** Rapikan item sebelum dikirim ke klien / ditulis ke file. */
export function serializeItem(item) {
  return {
    ...item,
    address: formatAddress(item.address),
    whatsappLink: whatsappLink(item),
  };
}

