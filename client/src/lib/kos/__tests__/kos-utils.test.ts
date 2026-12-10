import { describe, expect, it } from "vitest";
import { KOS_JOB_STATUS, type KosItem, type KosJob } from "@kost-finder/shared";
import {
  clampStarCount,
  computeJobProgressPercent,
  formatDistance,
  formatRating,
} from "../format.js";
import {
  SORT_KEY,
  computeKosStats,
  filterAndSortKosItems,
  parseSortKey,
} from "../use-kos-filters.js";

function makeItem(overrides: Partial<KosItem> & { id: string; name: string }): KosItem {
  return {
    url: `https://www.google.com/maps/place/${overrides.id}`,
    lat: -6.227,
    lng: 106.832,
    distance: 500,
    category: "Kos-kosan",
    phone: null,
    whatsapp: null,
    whatsappLink: null,
    website: null,
    address: null,
    rating: null,
    reviewCount: null,
    priceRange: null,
    plusCode: null,
    hours: null,
    photoCount: null,
    reviews: null,
    enriched: true,
    waChecked: true,
    ...overrides,
  };
}

function makeJob(overrides: Partial<KosJob> = {}): KosJob {
  return {
    id: "job-test",
    createdAt: 1000,
    status: KOS_JOB_STATUS.QUEUED,
    origin: { label: "Origin", lat: -6.2, lng: 106.8 },
    maxDistance: 3000,
    queries: ["kos"],
    progress: { phase: "queued", message: "Antre" },
    items: [],
    log: [],
    ...overrides,
  };
}

describe("client kos formatters", () => {
  it("formats distances in meters and kilometers", () => {
    expect(formatDistance(350)).toBe("350 m");
    expect(formatDistance(1250)).toBe("1.25 km");
    expect(formatDistance(5000, 1)).toBe("5.0 km");
    expect(formatDistance(-10)).toBe("0 m");
  });

  it("formats ratings with Indonesian comma and clamps star counts", () => {
    expect(formatRating(4.7)).toBe("4,7");
    expect(clampStarCount(4.6)).toBe(5);
    expect(clampStarCount(99)).toBe(5);
    expect(clampStarCount(-3)).toBe(0);
    expect(clampStarCount(Number.NaN)).toBe(0);
  });

  it("computes deterministic job progress percentages", () => {
    expect(computeJobProgressPercent(makeJob())).toBe(5);
    expect(
      computeJobProgressPercent(
        makeJob({
          status: KOS_JOB_STATUS.SEARCHING,
          progress: { phase: "search", message: "", queryIndex: 2, queryTotal: 4 },
        }),
      ),
    ).toBe(18);
    expect(
      computeJobProgressPercent(
        makeJob({
          status: KOS_JOB_STATUS.ENRICHING,
          progress: { phase: "enrich", message: "", done: 5, total: 10 },
        }),
      ),
    ).toBe(68);
    expect(
      computeJobProgressPercent(makeJob({ status: KOS_JOB_STATUS.DONE })),
    ).toBe(100);
  });
});

describe("client kos filter and stats helpers", () => {
  const sampleItems: KosItem[] = [
    makeItem({
      id: "1",
      name: "Kos Melati",
      distance: 800,
      phone: "08123",
      whatsappLink: "https://wa.me/628123",
      rating: 4.8,
      reviewCount: 10,
      address: "Tebet Barat",
    }),
    makeItem({
      id: "2",
      name: "Kos Mawar",
      distance: 250,
      phone: "08567",
      rating: 4.2,
      reviewCount: 45,
      address: "Kuningan",
    }),
    makeItem({
      id: "3",
      name: "Kos Kenanga",
      distance: 500,
      rating: null,
      reviewCount: null,
      address: "Setiabudi",
    }),
  ];

  it("filters by keyword, phone, WhatsApp, and minimum rating", () => {
    expect(
      filterAndSortKosItems(sampleItems, {
        text: "tebet",
        sort: SORT_KEY.DISTANCE,
        onlyWhatsApp: true,
        onlyPhone: true,
        minRating: 4.5,
      }).map((i) => i.id),
    ).toEqual(["1"]);
  });

  it("sorts by distance, rating, and review count", () => {
    const base = { text: "", onlyWhatsApp: false, onlyPhone: false, minRating: 0 };
    expect(
      filterAndSortKosItems(sampleItems, { ...base, sort: SORT_KEY.DISTANCE }).map(
        (i) => i.id,
      ),
    ).toEqual(["2", "3", "1"]);
    expect(
      filterAndSortKosItems(sampleItems, { ...base, sort: SORT_KEY.RATING }).map(
        (i) => i.id,
      ),
    ).toEqual(["1", "2", "3"]);
    expect(
      filterAndSortKosItems(sampleItems, { ...base, sort: SORT_KEY.REVIEWS }).map(
        (i) => i.id,
      ),
    ).toEqual(["2", "1", "3"]);
    expect(parseSortKey("rating")).toBe(SORT_KEY.RATING);
    expect(parseSortKey("unknown")).toBe(SORT_KEY.DISTANCE);
  });

  it("computes summary stats accurately", () => {
    const stats = computeKosStats(sampleItems);
    expect(stats.withPhone).toBe(2);
    expect(stats.withWa).toBe(1);
    expect(stats.avgRating).toBeCloseTo(4.5, 5);
  });
});
