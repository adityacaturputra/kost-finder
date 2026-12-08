import { describe, expect, it } from "vitest";
import {
  MAX_JOB_LOG_LINES,
  applyKosSseEvent,
  upsertKosItemImmutable,
  type KosItem,
  type KosJob,
} from "../index.js";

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
    enriched: false,
    waChecked: false,
    ...overrides,
  };
}

function makeJob(): KosJob {
  return {
    id: "job-1",
    createdAt: 1000,
    status: "queued",
    origin: { label: "XL Tower", lat: -6.2271, lng: 106.8327 },
    maxDistance: 3000,
    queries: ["kos"],
    progress: { phase: "queued", message: "Menunggu antrean" },
    items: [],
    log: [],
  };
}

describe("upsertKosItemImmutable", () => {
  it("inserts items sorted by distance without mutating the original array", () => {
    const first = makeItem({ id: "a", name: "Kos A", distance: 900 });
    const second = makeItem({ id: "b", name: "Kos B", distance: 300 });
    const initial: KosItem[] = [first];

    const updated = upsertKosItemImmutable(initial, second);

    expect(initial).toHaveLength(1);
    expect(updated.map((i) => i.id)).toEqual(["b", "a"]);
  });

  it("updates an existing item in place when enriched details arrive", () => {
    const initial = [
      makeItem({ id: "a", name: "Kos A", distance: 300 }),
      makeItem({ id: "b", name: "Kos B", distance: 800 }),
    ];

    const enriched = makeItem({
      id: "a",
      name: "Kos A",
      distance: 300,
      phone: "08123456789",
      whatsappLink: "https://wa.me/628123456789",
      rating: 4.8,
      enriched: true,
      waChecked: true,
    });

    const updated = upsertKosItemImmutable(initial, enriched);
    expect(updated).toHaveLength(2);
    expect(updated[0].phone).toBe("08123456789");
    expect(updated[0].whatsappLink).toBe("https://wa.me/628123456789");
    expect(updated[0].enriched).toBe(true);
    expect(initial[0].phone).toBeNull();
  });
});

describe("applyKosSseEvent", () => {
  it("applies snapshot, incremental items, progress, log, and done events", () => {
    let state: KosJob | null = null;

    state = applyKosSseEvent(state, {
      event: "snapshot",
      data: { job: makeJob() },
    });
    expect(state?.status).toBe("queued");

    state = applyKosSseEvent(state, {
      event: "status",
      data: {
        status: "searching",
        progress: { phase: "search", message: 'Mencari "kos"', queryIndex: 1, queryTotal: 1 },
      },
    });
    expect(state?.status).toBe("searching");

    const foundItem = makeItem({ id: "k1", name: "Kos Melati", distance: 250 });
    state = applyKosSseEvent(state, {
      event: "item",
      data: { item: foundItem, mode: "found", total: 1 },
    });
    expect(state?.items).toHaveLength(1);
    expect(state?.items[0].enriched).toBe(false);

    state = applyKosSseEvent(state, {
      event: "item",
      data: {
        item: {
          ...foundItem,
          phone: "085712345678",
          whatsappLink: "https://wa.me/6285712345678",
          enriched: true,
          waChecked: true,
        },
        mode: "updated",
        total: 1,
      },
    });
    expect(state?.items).toHaveLength(1);
    expect(state?.items[0].phone).toBe("085712345678");
    expect(state?.items[0].enriched).toBe(true);

    state = applyKosSseEvent(state, {
      event: "log",
      data: { line: "09:00:00 · Job dimulai" },
    });
    expect(state?.log).toEqual(["09:00:00 · Job dimulai"]);

    state = applyKosSseEvent(state, {
      event: "done",
      data: {
        status: "done",
        progress: { phase: "done", message: "Selesai", done: 1, total: 1 },
        total: 1,
        finishedAt: 2000,
      },
    });
    expect(state?.status).toBe("done");
    expect(state?.finishedAt).toBe(2000);
  });

  it("caps log length at MAX_JOB_LOG_LINES", () => {
    let state: KosJob | null = makeJob();
    for (let i = 0; i < MAX_JOB_LOG_LINES + 25; i += 1) {
      state = applyKosSseEvent(state, {
        event: "log",
        data: { line: `line-${i}` },
      });
    }
    expect(state?.log).toHaveLength(MAX_JOB_LOG_LINES);
    expect(state?.log[0]).toBe("line-25");
  });
});
