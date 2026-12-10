import { describe, expect, it } from "vitest";
import {
  KOS_JOB_STATUS,
  KOS_PROVIDER,
  type KosItem,
  type KosJob,
} from "@kost-finder/shared";
import {
  HISTORY_LIMITS,
  HISTORY_STORAGE_KEYS,
  buildHistorySignature,
  createSavedSearchEntry,
  hydrateJobFromHistory,
  readAutoSavePreference,
  readSearchHistory,
  removeSearchHistoryEntry,
  upsertSearchHistoryEntry,
  writeAutoSavePreference,
  writeSearchHistory,
  type SavedSearchEntry,
  type StorageLike,
} from "../search-history-storage.js";

function makeMemoryStorage(maxBytes = Number.POSITIVE_INFINITY): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      if (value.length > maxBytes) {
        throw new Error("QuotaExceededError");
      }
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function makeItem(id: string): KosItem {
  return {
    id,
    name: `Kos ${id}`,
    url: `https://www.google.com/maps/place/${id}`,
    lat: -6.227,
    lng: 106.832,
    distance: 400,
    category: "Kos-kosan",
    phone: "08123456789",
    whatsapp: "628123456789",
    whatsappLink: "https://wa.me/628123456789",
    website: null,
    address: "Jl. Tebet Barat",
    rating: 4.6,
    reviewCount: 15,
    priceRange: null,
    plusCode: null,
    hours: null,
    photoCount: null,
    reviews: null,
    enriched: true,
    waChecked: true,
  };
}

function makeJob(overrides: Partial<KosJob> = {}): KosJob {
  return {
    id: "job-1",
    createdAt: 1_000,
    finishedAt: 2_000,
    status: KOS_JOB_STATUS.DONE,
    provider: KOS_PROVIDER.GMAPS_API,
    origin: { label: "XL Center Jakarta", lat: -6.2271, lng: 106.8327 },
    maxDistance: 3000,
    queries: ["kos", "kost"],
    progress: { phase: KOS_JOB_STATUS.DONE, message: "Selesai" },
    items: [makeItem("a"), makeItem("b")],
    log: ["done"],
    ...overrides,
  };
}

describe("search history localStorage store", () => {
  it("deduplicates identical origin/radius/query searches and orders newest first", () => {
    const first = createSavedSearchEntry(makeJob({ id: "job-1" }), undefined, 100);
    const second = createSavedSearchEntry(
      makeJob({
        id: "job-2",
        origin: { label: "Stasiun Tebet", lat: -6.2261, lng: 106.8584 },
      }),
      undefined,
      200,
    );
    const duplicateOfFirst = createSavedSearchEntry(
      makeJob({ id: "job-3", queries: ["kost", "kos"] }),
      undefined,
      300,
    );

    expect(buildHistorySignature(first)).toBe(
      buildHistorySignature(duplicateOfFirst),
    );

    let entries = upsertSearchHistoryEntry([], first);
    entries = upsertSearchHistoryEntry(entries, second);
    entries = upsertSearchHistoryEntry(entries, duplicateOfFirst);

    expect(entries.map((e) => e.id)).toEqual(["job-3", "job-2"]);
  });

  it("enforces max entry cap and supports single-item removal", () => {
    let entries: SavedSearchEntry[] = [];
    for (let i = 0; i < HISTORY_LIMITS.MAX_ENTRIES + 4; i += 1) {
      const entry = createSavedSearchEntry(
        makeJob({
          id: `job-${i}`,
          origin: { label: `Lokasi ${i}`, lat: -6.2 + i * 0.01, lng: 106.8 },
        }),
        undefined,
        i * 100,
      );
      entries = upsertSearchHistoryEntry(entries, entry);
    }

    expect(entries).toHaveLength(HISTORY_LIMITS.MAX_ENTRIES);
    const afterRemove = removeSearchHistoryEntry(entries, entries[0].id);
    expect(afterRemove).toHaveLength(HISTORY_LIMITS.MAX_ENTRIES - 1);
  });

  it("persists, reads, and hydrates saved jobs with cached reviews", () => {
    const storage = makeMemoryStorage();
    const entry = createSavedSearchEntry(
      makeJob({ id: "job-reviews" }),
      {
        a: [
          {
            author: "Andi",
            rating: 5,
            date: "1 minggu lalu",
            meta: null,
            text: "Bersih dan tenang",
          },
        ],
      },
      5_000,
    );

    writeSearchHistory([entry], storage);
    const loaded = readSearchHistory(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].reviewCache?.a).toHaveLength(1);

    const hydrated = hydrateJobFromHistory(loaded[0]);
    expect(hydrated.status).toBe(KOS_JOB_STATUS.DONE);
    expect(hydrated.items).toHaveLength(2);
    expect(hydrated.progress.message).toContain("0 request API");
  });

  it("trims oldest entries gracefully when localStorage quota is exceeded", () => {
    const entry1 = createSavedSearchEntry(
      makeJob({
        id: "new-entry",
        origin: { label: "Lokasi Baru", lat: -6.21, lng: 106.81 },
      }),
      undefined,
      200,
    );
    const entry2 = createSavedSearchEntry(
      makeJob({
        id: "old-entry",
        origin: { label: "Lokasi Lama", lat: -6.25, lng: 106.85 },
      }),
      undefined,
      100,
    );

    const singleSize = JSON.stringify([entry1]).length + 10;
    const tightStorage = makeMemoryStorage(singleSize);

    const persisted = writeSearchHistory([entry1, entry2], tightStorage);
    expect(persisted.map((e) => e.id)).toEqual(["new-entry"]);
    expect(readSearchHistory(tightStorage).map((e) => e.id)).toEqual([
      "new-entry",
    ]);
  });

  it("handles corrupted storage JSON and auto-save preferences safely", () => {
    const storage = makeMemoryStorage();
    storage.setItem(HISTORY_STORAGE_KEYS.ENTRIES, "{invalid-json");
    expect(readSearchHistory(storage)).toEqual([]);

    expect(readAutoSavePreference(storage)).toBe(true);
    writeAutoSavePreference(false, storage);
    expect(readAutoSavePreference(storage)).toBe(false);
    writeAutoSavePreference(true, storage);
    expect(readAutoSavePreference(storage)).toBe(true);
  });
});
