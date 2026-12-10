import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  KOS_PROVIDER,
  adaptGmapsPlaceToKosItem,
  adaptGmapsPlaceToOrigin,
  adaptGmapsReviews,
  isLikelyKosPlace,
  type GmapsPlace,
  type KosItem,
  type KosJob,
} from "@kost-finder/shared";
import { createApp } from "../app.js";
import type { JobRunContext } from "../lib/job-types.js";
import {
  CachedKosProvider,
  GoogleMapsApiKosProvider,
  KosProviderFactory,
  ProviderUnavailableError,
  type KosDataProvider,
} from "../lib/providers/index.js";

function makeSamplePlace(overrides: Partial<GmapsPlace> = {}): GmapsPlace {
  return {
    id: "ChIJ-kos-123",
    displayName: { text: "Kost Melati Kuningan", languageCode: "id" },
    formattedAddress: "Jl. Kuningan No. 12, Daerah Khusus Ibukota Jakarta",
    location: { latitude: -6.2275, longitude: 106.833 },
    googleMapsUri: "https://maps.google.com/?cid=123456",
    nationalPhoneNumber: "0812-3456-7890",
    websiteUri: "https://kostmelati.example.com",
    rating: 4.8,
    userRatingCount: 42,
    primaryType: "lodging",
    primaryTypeDisplayName: { text: "Kos-kosan" },
    priceLevel: "PRICE_LEVEL_INEXPENSIVE",
    plusCode: { compoundCode: "QRCM+GX Kuningan" },
    regularOpeningHours: { weekdayDescriptions: ["Senin: Buka 24 jam"] },
    currentOpeningHours: { openNow: true },
    photos: [{ name: "places/1/photos/a" }, { name: "places/1/photos/b" }],
    reviews: [
      {
        authorAttribution: { displayName: "Andi" },
        rating: 5,
        relativePublishTimeDescription: "2 minggu lalu",
        text: { text: "Bersih, tenang, dan dekat perkantoran." },
      },
    ],
    ...overrides,
  };
}

function makeJob(overrides: Partial<KosJob> = {}): KosJob {
  return {
    id: "job-1",
    createdAt: Date.now(),
    status: "queued",
    provider: KOS_PROVIDER.GMAPS_API,
    origin: { label: "XL Center", lat: -6.2271, lng: 106.8327 },
    maxDistance: 3000,
    queries: ["kos"],
    progress: { phase: "queued", message: "Queued" },
    items: [],
    log: [],
    ...overrides,
  };
}

function createMockRunContext() {
  const items: KosItem[] = [];
  const logs: string[] = [];
  const abortController = new AbortController();
  const ctx: JobRunContext = {
    signal: abortController.signal,
    setStatus: vi.fn(),
    setProgress: vi.fn(),
    upsertItem: vi.fn((item) => {
      items.push(item);
    }),
    pushLog: vi.fn((line) => {
      logs.push(line);
    }),
  };
  return { ctx, items, logs, abortController };
}

describe("Google Places API Adapter", () => {
  it("adapts place payload into origin, KosItem, and reviews", () => {
    const place = makeSamplePlace();
    const origin = adaptGmapsPlaceToOrigin(place);
    expect(origin).toEqual({
      label: "Kost Melati Kuningan",
      lat: -6.2275,
      lng: 106.833,
      url: "https://maps.google.com/?cid=123456",
      address: "Jl. Kuningan No. 12, DKI Jakarta",
    });

    const item = adaptGmapsPlaceToKosItem(place, {
      label: "XL Center",
      lat: -6.2271,
      lng: 106.8327,
    });
    expect(item).not.toBeNull();
    expect(item?.id).toBe("gmaps:ChIJ-kos-123");
    expect(item?.placeId).toBe("ChIJ-kos-123");
    expect(item?.phone).toBe("081234567890");
    expect(item?.whatsappLink).toBe("https://wa.me/6281234567890");
    expect(item?.priceRange).toBe("Terjangkau");
    expect(item?.hours).toBe("Buka 24 jam");
    expect(item?.photoCount).toBe("2");
    expect(item?.enriched).toBe(true);

    const reviews = adaptGmapsReviews(place, 5);
    expect(reviews.reviews).toHaveLength(1);
    expect(reviews.reviews[0].author).toBe("Andi");

    expect(isLikelyKosPlace(place)).toBe(true);
    expect(
      isLikelyKosPlace({
        displayName: { text: "Bank Central" },
        primaryType: "bank",
        types: ["bank", "finance"],
      }),
    ).toBe(false);
  });
});

describe("GoogleMapsApiKosProvider (Strategy)", () => {
  it("geocodes, paginates search results, fetches detail by placeId, and redacts key on errors", async () => {
    const fetchMock = vi.fn(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers["X-Goog-Api-Key"]).toBe("test-secret-key-xyz");
      expect(headers["X-Goog-FieldMask"]).toBeTruthy();

      if (url.includes(":searchText")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        if (body.pageSize === 1) {
          return new Response(JSON.stringify({ places: [makeSamplePlace()] }), {
            status: 200,
          });
        }
        if (body.pageToken === "page-2") {
          return new Response(
            JSON.stringify({
              places: [
                makeSamplePlace({
                  id: "ChIJ-kos-456",
                  displayName: { text: "Kos Putra Setiabudi" },
                }),
                makeSamplePlace({
                  id: "ChIJ-far",
                  displayName: { text: "Kos Terlalu Jauh" },
                  location: { latitude: -6.5, longitude: 106.9 },
                }),
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            places: [makeSamplePlace()],
            nextPageToken: "page-2",
          }),
          { status: 200 },
        );
      }

      if (url.includes("/v1/places/ChIJ-kos-123")) {
        return new Response(JSON.stringify(makeSamplePlace()), { status: 200 });
      }

      return new Response(
        JSON.stringify({
          error: { message: "Invalid key test-secret-key-xyz rejected" },
        }),
        { status: 403 },
      );
    });

    const provider = new GoogleMapsApiKosProvider({
      apiKey: "test-secret-key-xyz",
      maxPagesPerQuery: 2,
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    const geocoded = await provider.geocode("Kuningan Jakarta");
    expect(geocoded?.label).toBe("Kost Melati Kuningan");

    const { ctx, items } = createMockRunContext();
    await provider.runSearchJob(makeJob(), ctx);
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.id)).toEqual([
      "gmaps:ChIJ-kos-123",
      "gmaps:ChIJ-kos-456",
    ]);

    const detail = await provider.fetchDetail({
      placeId: "ChIJ-kos-123",
      limit: 5,
    });
    expect(detail.reviews.reviews).toHaveLength(1);

    await expect(
      provider.fetchDetail({ placeId: "bad-id", limit: 5 }),
    ).rejects.toThrow("Invalid key [REDACTED] rejected");
  });
});

describe("CachedKosProvider (Decorator)", () => {
  it("caches geocode, detail, and search job results within TTL and refreshes after expiry", async () => {
    let clock = 1_000_000;
    const inner: KosDataProvider = {
      id: KOS_PROVIDER.GMAPS_API,
      geocode: vi.fn(async (query: string) => ({
        label: query,
        lat: -6.2271,
        lng: 106.8327,
        url: "https://maps.google.com",
        address: "Jakarta",
      })),
      fetchDetail: vi.fn(async () => ({
        details: {
          name: "Kos Cache",
          phone: "08123456789",
          address: "Jl. Cache",
          website: null,
          whatsapp: null,
          rating: 4.5,
          reviewCount: 10,
          category: "Kos",
          priceRange: null,
          plusCode: null,
          hours: null,
          photoCount: null,
          waChecked: false,
        },
        reviews: { rating: 4.5, reviewCount: 10, reviews: [] },
      })),
      runSearchJob: vi.fn(async (_job, ctx) => {
        ctx.upsertItem(
          adaptGmapsPlaceToKosItem(makeSamplePlace(), {
            label: "XL",
            lat: -6.2271,
            lng: 106.8327,
          })!,
          "found",
        );
      }),
    };

    const cached = new CachedKosProvider(inner, {
      geocodeTtlMs: 5_000,
      detailTtlMs: 5_000,
      searchTtlMs: 5_000,
      now: () => clock,
    });

    await cached.geocode("Tebet");
    await cached.geocode("tebet ");
    expect(inner.geocode).toHaveBeenCalledTimes(1);

    await cached.fetchDetail({ placeId: "p1", limit: 5 });
    await cached.fetchDetail({ placeId: "p1", limit: 5 });
    expect(inner.fetchDetail).toHaveBeenCalledTimes(1);

    const run1 = createMockRunContext();
    await cached.runSearchJob(makeJob(), run1.ctx);
    const run2 = createMockRunContext();
    await cached.runSearchJob(makeJob(), run2.ctx);
    expect(inner.runSearchJob).toHaveBeenCalledTimes(1);
    expect(run2.items).toHaveLength(1);
    expect(run2.logs.some((line) => line.includes("Cache hit"))).toBe(true);

    // Advance past TTL -> inner provider is invoked again.
    clock += 10_000;
    await cached.geocode("Tebet");
    expect(inner.geocode).toHaveBeenCalledTimes(2);
  });
});

describe("KosProviderFactory & API routing", () => {
  it("resolves availability, defaults, and rejects unavailable gmaps_api requests", () => {
    const withoutKey = new KosProviderFactory({ env: {} });
    expect(withoutKey.getDefaultProviderId()).toBe(KOS_PROVIDER.SCRAPER);
    expect(withoutKey.getAvailability().providers.gmaps_api.available).toBe(false);
    expect(() => withoutKey.getProvider(KOS_PROVIDER.GMAPS_API)).toThrow(
      ProviderUnavailableError,
    );

    const withKey = new KosProviderFactory({
      env: { GMAPS_API_KEY: "dummy-key-value" },
    });
    expect(withKey.getDefaultProviderId()).toBe(KOS_PROVIDER.GMAPS_API);
    const availabilityJson = JSON.stringify(withKey.getAvailability());
    expect(availabilityJson).not.toContain("dummy-key-value");
    expect(withKey.getProvider(KOS_PROVIDER.GMAPS_API)).toBeInstanceOf(
      CachedKosProvider,
    );

    const scraperDefault = new KosProviderFactory({
      env: { GMAPS_API_KEY: "dummy-key-value", KOS_PROVIDER: "scraper" },
    });
    expect(scraperDefault.getDefaultProviderId()).toBe(KOS_PROVIDER.SCRAPER);
  });

  it("exposes provider availability in /health and routes requests to the chosen provider", async () => {
    const mockApiProvider: KosDataProvider = {
      id: KOS_PROVIDER.GMAPS_API,
      geocode: vi.fn(async () => ({
        label: "API Origin",
        lat: -6.22,
        lng: 106.83,
        url: "https://maps.google.com/?cid=1",
        address: "Jakarta",
      })),
      fetchDetail: vi.fn(async () => ({
        details: {
          name: "API Kos",
          phone: "08123456789",
          address: "Jl. API",
          website: null,
          whatsapp: null,
          rating: 4.9,
          reviewCount: 20,
          category: "Kos-kosan",
          priceRange: null,
          plusCode: null,
          hours: null,
          photoCount: null,
          waChecked: false,
        },
        reviews: {
          rating: 4.9,
          reviewCount: 20,
          reviews: [
            {
              author: "API Reviewer",
              rating: 5,
              date: "1 hari lalu",
              meta: "Google Maps API",
              text: "Mantap",
            },
          ],
        },
      })),
      runSearchJob: vi.fn(async (_job, ctx) => {
        ctx.upsertItem(
          adaptGmapsPlaceToKosItem(makeSamplePlace(), {
            label: "Origin",
            lat: -6.2271,
            lng: 106.8327,
          })!,
          "found",
        );
      }),
    };

    const scraperGeocode = vi.fn(async () => ({
      label: "Scraper Origin",
      lat: -6.23,
      lng: 106.85,
      url: "https://www.google.com/maps/place/Scraper",
      address: "Tebet",
    }));

    const providerFactory = new KosProviderFactory({
      env: {},
      gmapsApiProvider: mockApiProvider,
      scraper: {
        geocode: scraperGeocode,
        detail: vi.fn(),
      },
      scraperRunner: vi.fn(async () => {}),
    });

    const app = createApp({ providerFactory, enableLogging: false });

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.providers.defaultProvider).toBe(KOS_PROVIDER.GMAPS_API);
    expect(health.body.providers.providers.gmaps_api.available).toBe(true);
    expect(health.body.providers.providers.scraper.available).toBe(true);

    const apiGeo = await request(app)
      .post("/api/kos/geocode")
      .send({ query: "Kuningan", provider: KOS_PROVIDER.GMAPS_API });
    expect(apiGeo.status).toBe(200);
    expect(apiGeo.body.provider).toBe(KOS_PROVIDER.GMAPS_API);
    expect(apiGeo.body.origin.label).toBe("API Origin");

    const scraperGeo = await request(app)
      .post("/api/kos/geocode")
      .send({ query: "Tebet", provider: KOS_PROVIDER.SCRAPER });
    expect(scraperGeo.status).toBe(200);
    expect(scraperGeo.body.provider).toBe(KOS_PROVIDER.SCRAPER);
    expect(scraperGeo.body.origin.label).toBe("Scraper Origin");

    const detailByPlaceId = await request(app).post("/api/kos/detail").send({
      placeId: "ChIJ-kos-123",
      provider: KOS_PROVIDER.GMAPS_API,
      limit: 5,
    });
    expect(detailByPlaceId.status).toBe(200);
    expect(detailByPlaceId.body.reviews.reviews[0].author).toBe("API Reviewer");

    const invalidProvider = await request(app).post("/api/kos/jobs").send({
      origin: { label: "Test", lat: -6.22, lng: 106.83 },
      provider: "unknown_provider",
    });
    expect(invalidProvider.status).toBe(400);

    const apiJob = await request(app).post("/api/kos/jobs").send({
      origin: { label: "Origin", lat: -6.2271, lng: 106.8327 },
      maxDistance: 3000,
      queries: ["kos"],
      provider: KOS_PROVIDER.GMAPS_API,
    });
    expect(apiJob.status).toBe(201);
    expect(apiJob.body.job.provider).toBe(KOS_PROVIDER.GMAPS_API);

    // Wait briefly for in-process mock job to finish, then verify full job snapshot & export.
    await new Promise((resolve) => setTimeout(resolve, 25));
    const snapshot = await request(app).get(`/api/kos/jobs/${apiJob.body.id}`);
    expect(snapshot.status).toBe(200);
    expect(snapshot.body.job.status).toBe("done");
    expect(snapshot.body.job.items).toHaveLength(1);
    expect(snapshot.body.job.items[0].placeId).toBe("ChIJ-kos-123");

    // Verify 400 rejection when gmaps_api is explicitly requested on a server without GMAPS_API_KEY.
    const scraperOnlyApp = createApp({
      providerFactory: new KosProviderFactory({ env: {} }),
      enableLogging: false,
    });
    const unavailableRes = await request(scraperOnlyApp)
      .post("/api/kos/jobs")
      .send({
        origin: { label: "Origin", lat: -6.2271, lng: 106.8327 },
        provider: KOS_PROVIDER.GMAPS_API,
      });
    expect(unavailableRes.status).toBe(400);
    expect(unavailableRes.body.error).toContain("GMAPS_API_KEY");
  });
});
