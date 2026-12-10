"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  isTerminalJobStatus,
  type KosJob,
  type KosReview,
} from "@kost-finder/shared";
import {
  HISTORY_STORAGE_KEYS,
  createSavedSearchEntry,
  readAutoSavePreference,
  readSearchHistory,
  removeSearchHistoryEntry,
  upsertSearchHistoryEntry,
  writeAutoSavePreference,
  writeSearchHistory,
  type SavedSearchEntry,
} from "./search-history-storage";

const EMPTY_ENTRIES: SavedSearchEntry[] = [];
const listeners = new Set<() => void>();

let cachedEntriesRaw: string | null | undefined;
let cachedEntries: SavedSearchEntry[] = EMPTY_ENTRIES;
let cachedAutoSaveRaw: string | null | undefined;
let cachedAutoSave = true;

function emitStoreChange(): void {
  cachedEntriesRaw = undefined;
  cachedAutoSaveRaw = undefined;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === HISTORY_STORAGE_KEYS.ENTRIES ||
      event.key === HISTORY_STORAGE_KEYS.AUTO_SAVE
    ) {
      emitStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getEntriesSnapshot(): SavedSearchEntry[] {
  if (typeof window === "undefined") return EMPTY_ENTRIES;
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEYS.ENTRIES);
    if (raw === cachedEntriesRaw) return cachedEntries;
    cachedEntriesRaw = raw;
    cachedEntries = readSearchHistory();
    return cachedEntries;
  } catch {
    return EMPTY_ENTRIES;
  }
}

function getAutoSaveSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEYS.AUTO_SAVE);
    if (raw === cachedAutoSaveRaw) return cachedAutoSave;
    cachedAutoSaveRaw = raw;
    cachedAutoSave = readAutoSavePreference();
    return cachedAutoSave;
  } catch {
    return true;
  }
}

function getServerEntriesSnapshot(): SavedSearchEntry[] {
  return EMPTY_ENTRIES;
}

function getServerAutoSaveSnapshot(): boolean {
  return true;
}

function persistUpsert(
  job: KosJob,
  reviewCache?: Readonly<Record<string, KosReview[] | null>>,
): void {
  const entry = createSavedSearchEntry(job, reviewCache);
  const current = readSearchHistory();
  const next = upsertSearchHistoryEntry(current, entry);
  writeSearchHistory(next);
  emitStoreChange();
}

export function useSearchHistory(options: {
  enabled: boolean;
  job: KosJob | null;
  reviewCache: Readonly<Record<string, KosReview[] | null>>;
}) {
  const { enabled, job, reviewCache } = options;
  const entries = useSyncExternalStore(
    subscribe,
    getEntriesSnapshot,
    getServerEntriesSnapshot,
  );
  const autoSave = useSyncExternalStore(
    subscribe,
    getAutoSaveSnapshot,
    getServerAutoSaveSnapshot,
  );

  // Track which completed job IDs were already auto-saved so manual delete sticks.
  const autoSavedJobIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled || !autoSave || !job) return;
    if (!isTerminalJobStatus(job.status) || job.items.length === 0) return;
    if (autoSavedJobIdsRef.current.has(job.id)) return;
    autoSavedJobIdsRef.current.add(job.id);
    persistUpsert(job, reviewCache);
  }, [enabled, autoSave, job, reviewCache]);

  // Keep already-saved entries updated when the user loads reviews for that job.
  const reviewCount = useMemo(
    () =>
      Object.values(reviewCache).reduce(
        (sum, list) => sum + (list ? list.length : 0),
        0,
      ),
    [reviewCache],
  );

  useEffect(() => {
    if (!enabled || !job || reviewCount === 0) return;
    const exists = readSearchHistory().some((entry) => entry.id === job.id);
    if (!exists) return;
    persistUpsert(job, reviewCache);
  }, [enabled, job, reviewCache, reviewCount]);

  const isCurrentJobSaved = useMemo(
    () => Boolean(job && entries.some((entry) => entry.id === job.id)),
    [entries, job],
  );

  const saveCurrentJob = useCallback(() => {
    if (!enabled || !job || job.items.length === 0) return;
    autoSavedJobIdsRef.current.add(job.id);
    persistUpsert(job, reviewCache);
  }, [enabled, job, reviewCache]);

  const removeEntry = useCallback((id: string) => {
    const next = removeSearchHistoryEntry(readSearchHistory(), id);
    writeSearchHistory(next);
    emitStoreChange();
  }, []);

  const clearHistory = useCallback(() => {
    writeSearchHistory([]);
    emitStoreChange();
  }, []);

  const toggleAutoSave = useCallback(() => {
    const next = !readAutoSavePreference();
    writeAutoSavePreference(next);
    emitStoreChange();
  }, []);

  const markJobLoadedFromHistory = useCallback((id: string) => {
    autoSavedJobIdsRef.current.add(id);
  }, []);

  return {
    entries,
    autoSave,
    isCurrentJobSaved,
    saveCurrentJob,
    removeEntry,
    clearHistory,
    toggleAutoSave,
    markJobLoadedFromHistory,
  };
}
