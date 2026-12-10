"use client";

import { useMemo, useState } from "react";
import type { KosItem } from "@kost-finder/shared";

/** Single Source of Truth for kos listing sort options. */
export const SORT_KEY = {
  DISTANCE: "distance",
  RATING: "rating",
  REVIEWS: "reviews",
} as const;

export type SortKey = (typeof SORT_KEY)[keyof typeof SORT_KEY];

export const SORT_OPTIONS: readonly { readonly value: SortKey; readonly label: string }[] = [
  { value: SORT_KEY.DISTANCE, label: "Terdekat" },
  { value: SORT_KEY.RATING, label: "Rating tertinggi" },
  { value: SORT_KEY.REVIEWS, label: "Ulasan terbanyak" },
];

export const MIN_RATING_OPTIONS: readonly { readonly value: number; readonly label: string }[] = [
  { value: 0, label: "Semua rating" },
  { value: 4, label: "Rating ≥ 4,0" },
  { value: 4.5, label: "Rating ≥ 4,5" },
];

export interface KosFilterCriteria {
  text: string;
  sort: SortKey;
  onlyWhatsApp: boolean;
  onlyPhone: boolean;
  minRating: number;
}

export interface KosStats {
  withPhone: number;
  withWa: number;
  avgRating: number | null;
}

/** Safely narrow an arbitrary string into a `SortKey` without unsafe casts. */
export function parseSortKey(value: string): SortKey {
  if (value === SORT_KEY.RATING) return SORT_KEY.RATING;
  if (value === SORT_KEY.REVIEWS) return SORT_KEY.REVIEWS;
  return SORT_KEY.DISTANCE;
}

/** Purely filter and sort kos listings (unit-testable). */
export function filterAndSortKosItems(
  items: readonly KosItem[],
  criteria: KosFilterCriteria,
): KosItem[] {
  const keyword = criteria.text.trim().toLowerCase();
  return items
    .filter((item) => {
      if (criteria.onlyWhatsApp && !item.whatsappLink) return false;
      if (criteria.onlyPhone && !item.phone) return false;
      if (criteria.minRating > 0 && (item.rating ?? 0) < criteria.minRating) {
        return false;
      }
      if (keyword) {
        const haystack =
          `${item.name} ${item.address ?? ""} ${item.category ?? ""}`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (criteria.sort === SORT_KEY.RATING) {
        return (b.rating ?? 0) - (a.rating ?? 0) || a.distance - b.distance;
      }
      if (criteria.sort === SORT_KEY.REVIEWS) {
        return (
          (b.reviewCount ?? 0) - (a.reviewCount ?? 0) || a.distance - b.distance
        );
      }
      return a.distance - b.distance;
    });
}

/** Compute summary stats for kos listings (phone, WhatsApp, average rating). */
export function computeKosStats(items: readonly KosItem[]): KosStats {
  let withPhone = 0;
  let withWa = 0;
  let ratingSum = 0;
  let ratedCount = 0;

  for (const item of items) {
    if (item.phone) withPhone += 1;
    if (item.whatsappLink) withWa += 1;
    if (item.rating && item.rating > 0) {
      ratingSum += item.rating;
      ratedCount += 1;
    }
  }

  return {
    withPhone,
    withWa,
    avgRating: ratedCount > 0 ? ratingSum / ratedCount : null,
  };
}

export function useKosFilters(items: readonly KosItem[]) {
  const [sort, setSort] = useState<SortKey>(SORT_KEY.DISTANCE);
  const [text, setText] = useState("");
  const [onlyWhatsApp, setOnlyWhatsApp] = useState(false);
  const [onlyPhone, setOnlyPhone] = useState(false);
  const [minRating, setMinRating] = useState(0);

  const visibleItems = useMemo(
    () =>
      filterAndSortKosItems(items, {
        text,
        sort,
        onlyWhatsApp,
        onlyPhone,
        minRating,
      }),
    [items, text, sort, onlyWhatsApp, onlyPhone, minRating],
  );

  const stats = useMemo(() => computeKosStats(items), [items]);

  return {
    sort,
    setSort,
    text,
    setText,
    onlyWhatsApp,
    setOnlyWhatsApp,
    onlyPhone,
    setOnlyPhone,
    minRating,
    setMinRating,
    visibleItems,
    stats,
  };
}
