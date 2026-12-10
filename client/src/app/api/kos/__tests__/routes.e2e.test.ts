import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  KOS_JOB_STATUS,
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  applyKosSseEvent,
  type GmapsPlace,
  type KosJob,
} from "@kost-finder/shared";
import { GET as getProviders } from "@/app/api/kos/providers/route";
import { POST as postGeocode } from "@/app/api/kos/geocode/route";
import { POST as postSearch } from "@/app/api/kos/search/route";
import { POST as postDetail } from "@/app/api/kos/detail/route";
import { parseSseBuffer } from "@/lib/kos/sse-stream";
import { resetNextGmapsService } from "@/lib/server/gmaps-service";

const ORIGINAL_ENV = {
  GMAPS_API_KEY: process.env.GMAPS_API_KEY,
  GMAPS_CACHE_TTL_MS: process.env.GMAPS_CACHE_TTL_MS,
  GMAPS_MAX_PAGES_PER_QUERY: process.env.GMAPS_MAX_PAGES_PER_QUERY,
};

function makePlace(overrides: Partial<GmapsPlace> = {}): GmapsPlace {
  return {
    id: "ChIJ-rumah21",
    displayName: { text: 'Kos "Rumah21"', languageCode: "id" },
    formattedAddress: "Jl. Karbela Sel. No.21, Daerah Khusus Ibukota Jakarta",
    location: { latitude: -6.2153, longitude: 106.8273 },
    googleMapsUri: "https://maps.google.com/?cid=212121",
    nationalPhoneNumber: "0821-7000-2321",
    rating: 4.8,
    userRatingCount: 81,
    primaryType: "lodging",
    primaryTypeDisplayName: { text: "Penginapan" },
    plusCode: { compoundCode: "QRMG+VW Karet Kuningan" },
    regularOpeningHours: { weekdayDescriptions: ["Senin: 08.00–21.30"] },
    currentOpeningHours: { openNow: true },
    ...overrides,
  };
}

function postJson(url: string, body: unknown, signal?: AbortSignal): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

describe("Next.js /api/kos/* Route Handlers E2E", () => {
  beforeEach(() => {
    resetNextGmapsService();
    delete process.env.GMAPS_API_KEY;
    delete process.env.GMAPS_CACHE_TTL_MS;
    delete process.env.GMAPS_MAX_PAGES_PER_QUERY;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetNextGmapsService();
    for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("TC1: GET /api/kos/providers reports availability without leaking API key", async () => {
    const resUnavailable = await getProviders();
    expect(resUnavailable.status).toBe(200);
    expect(resUnavailable.headers.get("cache-control")).toBe("no-store");
    const bodyUnavailable = await resUnavailable.json();
    expect(bodyUnavailable.provider).toMatchObject({
      id: KOS_PROVIDER.GMAPS_API,
      available: false,
      runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
    });

    process.env.GMAPS_API_KEY = "super-secret-demo-key-999";
    const resAvailable = await getProviders();
    const rawText = await resAvailable.text();
    expect(rawText).not.toContain("super-secret-demo-key-999");
    expect(JSON.parse(rawText).provider).toEqual({
      id: KOS_PROVIDER.GMAPS_API,
      available: true,
      runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
    });
  });

  it("TC2: POST /api/kos/geocode handles Maps URL fast-path, Places API lookup, and TTL cache", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ places: [makePlace()] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    // Direct Maps URL works even without GMAPS_API_KEY and makes 0 fetch calls.
    const urlRes = await postGeocode(
      postJson("http://localhost:3000/api/kos/geocode", {
        query: "https://www.google.com/maps/place/XL+Center/@-6.2271,106.8327,17z",
      }),
    );
    expect(urlRes.status).toBe(200);
    expect((await urlRes.json()).origin).toMatchObject({
      label: "XL Center",
      lat: -6.2271,
      lng: 106.8327,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Text geocode hits Google Places API once, then serves repeat request from cache.
    process.env.GMAPS_API_KEY = "test-api-key";
    const first = await postGeocode(
      postJson("http://localhost:3000/api/kos/geocode", { query: "Kuningan" }),
    );
    expect(first.status).toBe(200);
    expect((await first.json()).origin.label).toBe('Kos "Rumah21"');

    const second = await postGeocode(
      postJson("http://localhost:3000/api/kos/geocode", { query: "kuningan " }),
    );
    expect(second.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC3: POST /api/kos/search streams valid SSE frames, filters non-kos/out-of-radius, and caches repeat search", async () => {
    process.env.GMAPS_API_KEY = "test-api-key";
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          places: [
            makePlace({ id: "ChIJ-near", location: { latitude: -6.226, longitude: 106.832 } }),
            makePlace({
              id: "ChIJ-far",
              displayName: { text: "Kos Jauh Sekali" },
              location: { latitude: -6.45, longitude: 106.95 },
            }),
            {
              id: "ChIJ-bank",
              displayName: { text: "Bank Contoh" },
              location: { latitude: -6.227, longitude: 106.832 },
              primaryType: "bank",
              types: ["bank"],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const payload = {
      origin: { label: "XL Center", lat: -6.2271, lng: 106.8327 },
      maxDistance: 3000,
      queries: ["kos"],
    };

    const res1 = await postSearch(
      postJson("http://localhost:3000/api/kos/search", payload),
    );
    expect(res1.status).toBe(200);
    expect(res1.headers.get("content-type")).toContain("text/event-stream");

    const parsed1 = parseSseBuffer(await res1.text());
    let job: KosJob | null = null;
    for (const evt of parsed1.events) {
      job = applyKosSseEvent(job, evt);
    }

    expect(job?.status).toBe(KOS_JOB_STATUS.DONE);
    expect(job?.provider).toBe(KOS_PROVIDER.GMAPS_API);
    expect(job?.items).toHaveLength(1);
    expect(job?.items[0].placeId).toBe("ChIJ-near");
    expect(job?.items[0].whatsappLink).toBe("https://wa.me/6282170002321");

    // Second identical search serves from cache (0 extra external API calls).
    const res2 = await postSearch(
      postJson("http://localhost:3000/api/kos/search", payload),
    );
    const parsed2 = parseSseBuffer(await res2.text());
    let cachedJob: KosJob | null = null;
    for (const evt of parsed2.events) {
      cachedJob = applyKosSseEvent(cachedJob, evt);
    }
    expect(cachedJob?.items).toHaveLength(1);
    expect(cachedJob?.log.some((line) => line.includes("Cache hit"))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC4: POST /api/kos/search handles client AbortSignal cancellation cleanly", async () => {
    process.env.GMAPS_API_KEY = "test-api-key";
    const controller = new AbortController();
    const fetchMock = vi.fn(async () => {
      controller.abort();
      return new Response(JSON.stringify({ places: [makePlace()] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await postSearch(
      postJson(
        "http://localhost:3000/api/kos/search",
        {
          origin: { label: "XL Center", lat: -6.2271, lng: 106.8327 },
          maxDistance: 3000,
          queries: ["kos", "kost"],
        },
        controller.signal,
      ),
    );
    expect(res.status).toBe(200);
    await res.text();
    // Aborted after query 1, so query 2 was never requested.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC5: POST /api/kos/detail supports standard reviews, Maps Demo Key empty reviews, and redacts API key errors", async () => {
    process.env.GMAPS_API_KEY = "secret-key-abc";
    const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
      const url = String(input);
      if (url.includes("ChIJ-with-reviews")) {
        return new Response(
          JSON.stringify(
            makePlace({
              id: "ChIJ-with-reviews",
              reviews: [
                {
                  authorAttribution: { displayName: "Siti" },
                  rating: 5,
                  relativePublishTimeDescription: "1 minggu lalu",
                  text: { text: "Kamar rapi dan strategis." },
                },
              ],
            }),
          ),
          { status: 200 },
        );
      }
      if (url.includes("ChIJ-demo-key")) {
        // Maps Demo Key returns rating + userRatingCount (81) but omits reviews array.
        return new Response(
          JSON.stringify(makePlace({ id: "ChIJ-demo-key", reviews: undefined })),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ error: { message: "Denied for key secret-key-abc" } }),
        { status: 403 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    // Standard account with text reviews
    const withReviews = await postDetail(
      postJson("http://localhost:3000/api/kos/detail", {
        placeId: "ChIJ-with-reviews",
        limit: 5,
      }),
    );
    expect(withReviews.status).toBe(200);
    const withReviewsBody = await withReviews.json();
    expect(withReviewsBody.reviews.reviews).toHaveLength(1);
    expect(withReviewsBody.reviews.reviews[0].author).toBe("Siti");

    // Maps Demo Key empty-reviews case
    const demoKeyRes = await postDetail(
      postJson("http://localhost:3000/api/kos/detail", {
        placeId: "ChIJ-demo-key",
        limit: 5,
      }),
    );
    expect(demoKeyRes.status).toBe(200);
    const demoKeyBody = await demoKeyRes.json();
    expect(demoKeyBody.reviews.reviewCount).toBe(81);
    expect(demoKeyBody.reviews.reviews).toEqual([]);

    // Invalid body -> 400
    const badReq = await postDetail(
      postJson("http://localhost:3000/api/kos/detail", { url: "invalid" }),
    );
    expect(badReq.status).toBe(400);

    // Upstream API error -> key is redacted
    const errRes = await postDetail(
      postJson("http://localhost:3000/api/kos/detail", { placeId: "ChIJ-fail" }),
    );
    expect(errRes.status).toBe(500);
    const errBody = await errRes.json();
    expect(errBody.error).toContain("[REDACTED]");
    expect(errBody.error).not.toContain("secret-key-abc");
  });

  it("TC6: POST /api/kos/search with wideSearch=true fans out across 5 cardinal zones, dedupes, and uses distinct cache key", async () => {
    process.env.GMAPS_API_KEY = "test-api-key";
    const centersSeen: string[] = [];
    let callIdx = 0;

    const fetchMock = vi.fn(
      async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        callIdx += 1;
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          locationBias?: {
            circle?: { center?: { latitude: number; longitude: number } };
          };
        };
        const c = body.locationBias?.circle?.center;
        if (c) centersSeen.push(`${c.latitude.toFixed(3)},${c.longitude.toFixed(3)}`);

        return new Response(
          JSON.stringify({
            places: [
              // Unique place per zone + one shared duplicate across all zones
              makePlace({
                id: `ChIJ-zone-${callIdx}`,
                displayName: { text: `Kos Zona ${callIdx}` },
                location: { latitude: c?.latitude ?? -6.227, longitude: c?.longitude ?? 106.832 },
              }),
              makePlace({
                id: "ChIJ-shared-dup",
                displayName: { text: "Kos Duplikat" },
                location: { latitude: -6.227, longitude: 106.832 },
              }),
            ],
          }),
          { status: 200 },
        );
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await postSearch(
      postJson("http://localhost:3000/api/kos/search", {
        origin: { label: "XL Center", lat: -6.2271, lng: 106.8327 },
        maxDistance: 5000,
        queries: ["kos"],
        wideSearch: true,
      }),
    );
    expect(res.status).toBe(200);

    const parsed = parseSseBuffer(await res.text());
    let job: KosJob | null = null;
    for (const evt of parsed.events) {
      job = applyKosSseEvent(job, evt);
    }

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(new Set(centersSeen).size).toBe(5);
    expect(job?.wideSearch).toBe(true);
    // 5 unique zone items + 1 deduped shared item = 6 items total
    expect(job?.items).toHaveLength(6);
    expect(job?.log.some((line) => line.includes("5 zona"))).toBe(true);
  });
});
