/**
 * Pure localStorage persistence for saved kos search results.
 * Deduplicates identical searches, enforces a safe cap, and gracefully
 * trims older entries if browser storage quota is exceeded.
 */
import {
  KOS_JOB_STATUS,
  type KosItem,
  type KosJob,
  type KosOrigin,
  type KosProviderId,
  type KosReview,
} from "@kost-finder/shared";

/** Single Source of Truth for localStorage keys used by search history. */
export const HISTORY_STORAGE_KEYS = {
  ENTRIES: "kost-finder:search-history:v1",
  AUTO_SAVE: "kost-finder:search-history-autosave:v1",
} as const;

export const HISTORY_LIMITS = {
  MAX_ENTRIES: 15,
  MAX_REVIEWS_PER_ITEM: 5,
} as const;

export interface SavedSearchEntry {
  id: string;
  savedAt: number;
  origin: KosOrigin;
  maxDistance: number;
  queries: string[];
  provider?: KosProviderId;
  total: number;
  items: KosItem[];
  reviewCache?: Record<string, KosReview[]>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Build a normalized deduplication signature for a search configuration. */
export function buildHistorySignature(input: {
  origin: KosOrigin;
  maxDistance: number;
  queries: readonly string[];
}): string {
  const normalizedQueries = [...input.queries]
    .map((q) => q.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|");
  return `${input.origin.lat.toFixed(4)},${input.origin.lng.toFixed(4)}:${input.maxDistance}:${normalizedQueries}`;
}

function compactReviewCache(
  reviewCache?: Readonly<Record<string, KosReview[] | null>>,
): Record<string, KosReview[]> | undefined {
  if (!reviewCache) return undefined;
  const compacted: Record<string, KosReview[]> = {};
  for (const [id, reviews] of Object.entries(reviewCache)) {
    if (reviews && reviews.length > 0) {
      compacted[id] = reviews.slice(0, HISTORY_LIMITS.MAX_REVIEWS_PER_ITEM);
    }
  }
  return Object.keys(compacted).length > 0 ? compacted : undefined;
}

/** Create a serializable history snapshot from a job and optional review cache. */
export function createSavedSearchEntry(
  job: KosJob,
  reviewCache?: Readonly<Record<string, KosReview[] | null>>,
  savedAt = Date.now(),
): SavedSearchEntry {
  return {
    id: job.id,
    savedAt,
    origin: job.origin,
    maxDistance: job.maxDistance,
    queries: [...job.queries],
    provider: job.provider,
    total: job.items.length,
    items: job.items,
    reviewCache: compactReviewCache(reviewCache),
  };
}

/** Reconstruct a completed KosJob snapshot from a saved history entry. */
export function hydrateJobFromHistory(entry: SavedSearchEntry): KosJob {
  return {
    id: entry.id,
    createdAt: entry.savedAt,
    finishedAt: entry.savedAt,
    status: KOS_JOB_STATUS.DONE,
    provider: entry.provider,
    origin: entry.origin,
    maxDistance: entry.maxDistance,
    queries: [...entry.queries],
    progress: {
      phase: KOS_JOB_STATUS.DONE,
      message: `Dimuat dari riwayat lokal (${entry.items.length} kosan · 0 request API)`,
      found: entry.items.length,
      done: entry.items.length,
      total: entry.items.length,
    },
    items: entry.items,
    log: [],
  };
}

function isValidSavedEntry(value: unknown): value is SavedSearchEntry {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.savedAt === "number" &&
    typeof record.maxDistance === "number" &&
    Array.isArray(record.items) &&
    Boolean(record.origin && typeof record.origin === "object")
  );
}

/** Read and validate saved search entries from localStorage. */
export function readSearchHistory(
  storage: StorageLike | null = getDefaultStorage(),
): SavedSearchEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEYS.ENTRIES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidSavedEntry).slice(0, HISTORY_LIMITS.MAX_ENTRIES);
  } catch {
    return [];
  }
}

/** Insert or update an entry at the top of history, deduplicating identical searches. */
export function upsertSearchHistoryEntry(
  entries: readonly SavedSearchEntry[],
  next: SavedSearchEntry,
): SavedSearchEntry[] {
  const nextSignature = buildHistorySignature(next);
  const filtered = entries.filter(
    (entry) =>
      entry.id !== next.id && buildHistorySignature(entry) !== nextSignature,
  );
  return [next, ...filtered].slice(0, HISTORY_LIMITS.MAX_ENTRIES);
}

/** Remove a single entry by ID. */
export function removeSearchHistoryEntry(
  entries: readonly SavedSearchEntry[],
  id: string,
): SavedSearchEntry[] {
  return entries.filter((entry) => entry.id !== id);
}

/**
 * Persist entries to localStorage with automatic quota-exceeded trimming:
 * drops oldest entries if needed so the newest search is never lost.
 */
export function writeSearchHistory(
  entries: readonly SavedSearchEntry[],
  storage: StorageLike | null = getDefaultStorage(),
): SavedSearchEntry[] {
  if (!storage) return [...entries];
  let candidate = entries.slice(0, HISTORY_LIMITS.MAX_ENTRIES);

  while (candidate.length > 0) {
    try {
      storage.setItem(HISTORY_STORAGE_KEYS.ENTRIES, JSON.stringify(candidate));
      return candidate;
    } catch {
      if (candidate.length === 1) {
        // Last resort: strip cached reviews from the sole entry and retry once.
        const slim: SavedSearchEntry = { ...candidate[0], reviewCache: undefined };
        try {
          storage.setItem(HISTORY_STORAGE_KEYS.ENTRIES, JSON.stringify([slim]));
          return [slim];
        } catch {
          return [];
        }
      }
      candidate = candidate.slice(0, -1);
    }
  }

  try {
    storage.removeItem(HISTORY_STORAGE_KEYS.ENTRIES);
  } catch {
    // Ignore storage removal errors in restricted browser contexts.
  }
  return [];
}

/** Read the user's auto-save toggle preference (defaults to true). */
export function readAutoSavePreference(
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return true;
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEYS.AUTO_SAVE);
    if (raw === null) return true;
    return raw !== "false";
  } catch {
    return true;
  }
}

/** Persist the user's auto-save toggle preference. */
export function writeAutoSavePreference(
  enabled: boolean,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(HISTORY_STORAGE_KEYS.AUTO_SAVE, enabled ? "true" : "false");
  } catch {
    // Ignore storage write failures in private/quota-restricted contexts.
  }
}
