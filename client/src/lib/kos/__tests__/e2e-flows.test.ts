import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXPORT_FORMAT,
  KOS_JOB_STATUS,
  KOS_PROVIDER,
  KOS_SSE_EVENT,
  KOS_SSE_ITEM_MODE,
  applyKosSseEvent,
  type KosItem,
  type KosJob,
} from "@kost-finder/shared";
import { isGmapsReviewOmitted } from "@/components/kos/KosReviewsSection";
import { buildLocalExportFile } from "@/lib/kos/export-local";
import { streamNextKosSearch } from "@/lib/kos/sse-stream";
import {
  SORT_KEY,
  computeKosStats,
  filterAndSortKosItems,
} from "@/lib/kos/use-kos-filters";

function makeItem(overrides: Partial<KosItem> & { id: string; name: string }): KosItem {
  return {
    placeId: overrides.id,
    url: `https://maps.google.com/?cid=${overrides.id}`,
    lat: -6.227,
    lng: 106.832,
    distance: 300,
    category: "Penginapan",
    phone: "081234567890",
    whatsapp: null,
    whatsappLink: "https://wa.me/6281234567890",
    website: null,
    address: "Jl. Kuningan No. 1",
    rating: 4.7,
    reviewCount: 40,
    priceRange: null,
    plusCode: "QRMG+VW",
    hours: "Buka 24 jam",
    photoCount: "5",
    reviews: null,
    enriched: true,
    waChecked: false,
    ...overrides,
  };
}

describe("Client End-to-End Flow Coverage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("TC6: streams SSE response -> shared reducer -> filters/sorts -> stats", async () => {
    const itemA = makeItem({
      id: "gmaps:a",
      name: "Kos Melati",
      distance: 450,
      rating: 4.9,
      reviewCount: 81,
    });
    const itemB = makeItem({
      id: "gmaps:b",
      name: "Kos Anggrek Tanpa WA",
      distance: 180,
      phone: null,
      whatsappLink: null,
      rating: 4.1,
      reviewCount: 12,
    });

    const initialJob: KosJob = {
      id: "next-e2e-1",
      createdAt: 1000,
      status: KOS_JOB_STATUS.SEARCHING,
      provider: KOS_PROVIDER.GMAPS_API,
      origin: { label: "XL Center", lat: -6.2271, lng: 106.8327 },
      maxDistance: 3000,
      queries: ["kos"],
      progress: { phase: "search", message: "Mulai" },
      items: [],
      log: [],
    };

    const sseBody = [
      `id: 1\nevent: ${KOS_SSE_EVENT.SNAPSHOT}\ndata: ${JSON.stringify({ job: initialJob })}\n\n`,
      `id: 2\nevent: ${KOS_SSE_EVENT.ITEM}\ndata: ${JSON.stringify({ item: itemA, mode: KOS_SSE_ITEM_MODE.FOUND, total: 1 })}\n\n`,
      `id: 3\nevent: ${KOS_SSE_EVENT.ITEM}\ndata: ${JSON.stringify({ item: itemB, mode: KOS_SSE_ITEM_MODE.FOUND, total: 2 })}\n\n`,
      `id: 4\nevent: ${KOS_SSE_EVENT.DONE}\ndata: ${JSON.stringify({ status: KOS_JOB_STATUS.DONE, progress: { phase: "done", message: "Selesai", done: 2, total: 2 }, total: 2, finishedAt: 2000 })}\n\n`,
    ].join("");

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Split across arbitrary chunk boundaries to test incremental SSE reassembly.
        controller.enqueue(encoder.encode(sseBody.slice(0, 120)));
        controller.enqueue(encoder.encode(sseBody.slice(120)));
        controller.close();
      },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(stream, {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          }),
      ),
    );

    let state: KosJob | null = null;
    let opened = false;
    await streamNextKosSearch(
      {
        origin: initialJob.origin,
        maxDistance: initialJob.maxDistance,
        queries: initialJob.queries,
      },
      {
        onOpen: () => {
          opened = true;
        },
        onEvent: (event) => {
          state = applyKosSseEvent(state, event);
        },
      },
    );

    expect(opened).toBe(true);
    const finalJob = state as KosJob | null;
    expect(finalJob?.status).toBe(KOS_JOB_STATUS.DONE);
    expect(finalJob?.items.map((item) => item.id)).toEqual(["gmaps:b", "gmaps:a"]);

    const stats = computeKosStats(finalJob!.items);
    expect(stats).toEqual({
      withPhone: 1,
      withWa: 1,
      avgRating: 4.5,
    });

    const waOnly = filterAndSortKosItems(finalJob!.items, {
      text: "",
      onlyWhatsApp: true,
      onlyPhone: false,
      minRating: 4.5,
      sort: SORT_KEY.RATING,
    });
    expect(waOnly.map((item) => item.name)).toEqual(["Kos Melati"]);
  });

  it("TC7: generates offline-safe local Markdown and JSON exports", () => {
    const items = [makeItem({ id: "gmaps:1", name: 'Kos "Rumah21" | Setiabudi' })];
    const origin = { label: "XL Center", lat: -6.2271, lng: 106.8327 };

    const md = buildLocalExportFile({
      items,
      origin,
      maxDistance: 3000,
      format: EXPORT_FORMAT.MD,
    });
    expect(md.filename).toMatch(/^kos-xl-center-\d{4}-\d{2}-\d{2}\.md$/);
    expect(md.content).toContain("# Daftar Kosan Dekat XL Center");
    expect(md.content).toContain('Kos "Rumah21" \\| Setiabudi');
    expect(md.content).toContain("[WA](https://wa.me/6281234567890)");

    const json = buildLocalExportFile({
      items,
      origin,
      maxDistance: 3000,
      format: EXPORT_FORMAT.JSON,
    });
    expect(json.filename).toMatch(/\.json$/);
    const parsed = JSON.parse(json.content);
    expect(parsed.total).toBe(1);
    expect(parsed.items[0].id).toBe("gmaps:1");
  });

  it("TC8: detects Maps Demo Key omitted reviews accurately for hybrid Scraper fallback UI", () => {
    expect(isGmapsReviewOmitted(KOS_PROVIDER.GMAPS_API, 81, [])).toBe(true);
    expect(isGmapsReviewOmitted(KOS_PROVIDER.GMAPS_API, 0, [])).toBe(false);
    expect(isGmapsReviewOmitted(KOS_PROVIDER.GMAPS_API, 81, null)).toBe(false);
    expect(
      isGmapsReviewOmitted(KOS_PROVIDER.GMAPS_API, 81, [
        { author: "A", rating: 5, date: "now", meta: null, text: "Bagus" },
      ]),
    ).toBe(false);
    expect(isGmapsReviewOmitted(KOS_PROVIDER.SCRAPER, 81, [])).toBe(false);
  });
});
