import http from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import type { KosItem } from "@kost-finder/shared";
import { createApp } from "../app.js";
import { JobManager } from "../lib/jobs.js";
import type { KosScraperService } from "../routes/kos.js";

function makeItem(overrides: Partial<KosItem> & { id: string; name: string }): KosItem {
  return {
    url: `https://www.google.com/maps/place/${overrides.id}`,
    lat: -6.227,
    lng: 106.832,
    distance: 350,
    category: "Kos-kosan",
    phone: null,
    whatsapp: null,
    whatsappLink: null,
    website: null,
    address: "Jl. Kuningan No. 1",
    rating: 4.6,
    reviewCount: 15,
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

interface ParsedSseMessage {
  id: number | null;
  event: string;
  data: unknown;
}

function parseSseFrames(raw: string): ParsedSseMessage[] {
  const blocks = raw
    .split("\n\n")
    .map((block) => block.trim())
    .filter(Boolean);
  const messages: ParsedSseMessage[] = [];

  for (const block of blocks) {
    let id: number | null = null;
    let event = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith(":") || line.startsWith("retry:")) continue;
      if (line.startsWith("id:")) {
        id = Number(line.slice(3).trim());
      } else if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length > 0) {
      messages.push({
        id,
        event,
        data: JSON.parse(dataLines.join("\n")),
      });
    }
  }
  return messages;
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const activeServers: http.Server[] = [];

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop()!;
    srv.closeAllConnections?.();
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

async function startTestHttpServer(app: ReturnType<typeof createApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  activeServers.push(server);
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function createMockScraper(): KosScraperService {
  return {
    async geocode(query: string) {
      if (query.toLowerCase().includes("tidak-ada")) return null;
      return {
        label: `Mock ${query}`,
        lat: -6.2297,
        lng: 106.8562,
        url: "https://www.google.com/maps/place/Tebet",
        address: "Tebet, Jakarta Selatan",
      };
    },
    async detail() {
      return {
        details: {
          name: "Kos Mock",
          phone: "08123456789",
          address: "Jl. Tebet No. 1",
          website: null,
          whatsapp: null,
          rating: 4.8,
          reviewCount: 12,
          category: "Kos-kosan",
          priceRange: "Rp 1.500.000",
          plusCode: "QRCM+GX",
          hours: "Buka 24 jam",
          photoCount: "10",
          waChecked: true,
        },
        reviews: {
          rating: 4.8,
          reviewCount: 12,
          reviews: [
            {
              author: "Budi",
              rating: 5,
              date: "1 minggu lalu",
              meta: "Local Guide",
              text: "Bersih dan nyaman.",
            },
          ],
        },
      };
    },
  };
}

describe("Server API & SSE Integration", () => {
  it("streams kos findings incrementally via SSE and updates items as enrichment completes", async () => {
    const step1 = deferred<void>();
    const step2 = deferred<void>();

    const jobManager = new JobManager({
      runner: async (_job, ctx) => {
        ctx.setStatus("searching", {
          phase: "search",
          message: 'Mencari "kos"',
          queryIndex: 1,
          queryTotal: 1,
        });
        await step1.promise;

        ctx.upsertItem(
          makeItem({ id: "kos-1", name: "Kos Streaming Satu", distance: 250 }),
          "found",
        );
        ctx.upsertItem(
          makeItem({ id: "kos-2", name: "Kos Streaming Dua", distance: 600 }),
          "found",
        );

        ctx.setStatus("enriching", {
          phase: "enrich",
          message: "Mengambil detail kontak…",
          done: 0,
          total: 2,
          found: 0,
        });
        await step2.promise;

        ctx.upsertItem(
          makeItem({
            id: "kos-1",
            name: "Kos Streaming Satu",
            distance: 250,
            phone: "085774141417",
            whatsappLink: "https://wa.me/6285774141417",
            enriched: true,
            waChecked: true,
          }),
          "updated",
        );
        ctx.setProgress({
          phase: "enrich",
          message: "Kos Streaming Satu",
          done: 2,
          total: 2,
          found: 1,
        });
      },
    });

    const app = createApp({
      jobManager,
      scraper: createMockScraper(),
      allowedOrigins: ["http://localhost:3000"],
      heartbeatIntervalMs: 500,
      enableLogging: false,
    });
    const { baseUrl } = await startTestHttpServer(app);

    const createRes = await request(app)
      .post("/api/kos/jobs")
      .set("Origin", "http://localhost:3000")
      .send({
        origin: { label: "XL Smart Tower", lat: -6.2271, lng: 106.8327 },
        maxDistance: 3000,
        queries: ["kos"],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.headers["access-control-allow-origin"]).toBe("http://localhost:3000");

    const jobId = createRes.body.id as string;

    const rawStream = await new Promise<{
      statusCode: number;
      headers: http.IncomingHttpHeaders;
      body: string;
    }>((resolve, reject) => {
      const req = http.get(
        `${baseUrl}/api/kos/jobs/${jobId}/stream`,
        { headers: { Origin: "http://localhost:3000" } },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => {
            body += chunk;
            if (body.includes("event: snapshot")) {
              step1.resolve();
            }
            if (body.includes('"Kos Streaming Dua"')) {
              step2.resolve();
            }
          });
          res.on("end", () => {
            resolve({
              statusCode: res.statusCode ?? 0,
              headers: res.headers,
              body,
            });
          });
        },
      );
      req.on("error", reject);
    });

    expect(rawStream.statusCode).toBe(200);
    expect(rawStream.headers["content-type"]).toContain("text/event-stream");
    expect(rawStream.headers["x-accel-buffering"]).toBe("no");

    const events = parseSseFrames(rawStream.body);
    expect(events[0].event).toBe("snapshot");

    const itemEvents = events.filter((e) => e.event === "item");
    expect(itemEvents.length).toBeGreaterThanOrEqual(3);
    expect((itemEvents[0].data as { mode: string; item: KosItem }).mode).toBe("found");
    const enrichedUpdate = itemEvents.find(
      (e) =>
        (e.data as { mode: string; item: KosItem }).mode === "updated" &&
        (e.data as { item: KosItem }).item.phone === "085774141417",
    );
    expect(enrichedUpdate).toBeDefined();
    expect(events.at(-1)?.event).toBe("done");

    // Verify SSE listener cleaned up cleanly
    expect(jobManager.getStats().totalSseClients).toBe(0);
  });

  it("cleans up SSE listener immediately on client disconnect and supports cancel via DELETE", async () => {
    const hold = deferred<void>();
    const jobManager = new JobManager({
      runner: async (_job, ctx) => {
        ctx.setStatus("searching", { phase: "search", message: "Searching…" });
        await new Promise<void>((resolve) => {
          ctx.signal.addEventListener("abort", () => resolve());
          hold.promise.then(resolve);
        });
      },
    });

    const app = createApp({
      jobManager,
      scraper: createMockScraper(),
      enableLogging: false,
    });
    const { baseUrl } = await startTestHttpServer(app);

    const createRes = await request(app)
      .post("/api/kos/jobs")
      .send({
        origin: { label: "Tebet", lat: -6.229, lng: 106.855 },
        maxDistance: 2000,
        queries: ["kos"],
      });
    const jobId = createRes.body.id as string;

    // 1) Connect SSE client, verify active count = 1, then abruptly destroy connection
    await new Promise<void>((resolve, reject) => {
      const req = http.get(`${baseUrl}/api/kos/jobs/${jobId}/stream`, (res) => {
        res.once("data", () => {
          expect(jobManager.getStats().totalSseClients).toBe(1);
          req.destroy();
          resolve();
        });
      });
      req.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "ECONNRESET") return;
        reject(err);
      });
    });

    await new Promise((r) => setTimeout(r, 50));
    expect(jobManager.getStats().totalSseClients).toBe(0);

    // 2) Connect second SSE client, then cancel job via DELETE -> receives cancelled & ends
    const cancelledStreamPromise = new Promise<string>((resolve, reject) => {
      let cancelSent = false;
      const req = http.get(`${baseUrl}/api/kos/jobs/${jobId}/stream`, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          body += chunk;
          if (!cancelSent && body.includes("event: snapshot")) {
            cancelSent = true;
            void request(app)
              .delete(`/api/kos/jobs/${jobId}`)
              .then(() => {});
          }
        });
        res.on("end", () => resolve(body));
      });
      req.on("error", reject);
    });

    const cancelledBody = await cancelledStreamPromise;
    const cancelledEvents = parseSseFrames(cancelledBody);
    expect(cancelledEvents.at(-1)?.event).toBe("cancelled");
    expect(jobManager.getStats().totalSseClients).toBe(0);
    hold.resolve();
  });

  it("handles health, geocode, detail, export with exposed headers, and CORS enforcement", async () => {
    const jobManager = new JobManager({
      runner: async () => {},
    });
    const app = createApp({
      jobManager,
      scraper: createMockScraper(),
      allowedOrigins: [
        "http://localhost:3000",
        "https://kost-finder-*.vercel.app",
      ],
      enableLogging: false,
    });

    // Root `/` & `/health` (including Hugging Face Spaces healthcheck)
    const rootHealth = await request(app).get("/");
    expect(rootHealth.status).toBe(200);
    expect(rootHealth.body.status).toBe("ok");
    expect(rootHealth.headers["cache-control"]).toBe("no-store");

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.service).toBe("kost-finder-server");
    expect(health.body.limits.maxConcurrentJobs).toBeGreaterThan(0);

    // Wildcard Vercel preview origin allowed
    const previewHealth = await request(app)
      .get("/health")
      .set("Origin", "https://kost-finder-git-main.vercel.app");
    expect(previewHealth.status).toBe(200);
    expect(previewHealth.headers["access-control-allow-origin"]).toBe(
      "https://kost-finder-git-main.vercel.app",
    );

    // Geocode from Google Maps URL (no browser needed)
    const geoUrl = await request(app)
      .post("/api/kos/geocode")
      .send({
        query:
          "https://www.google.com/maps/place/XL+Center/@-6.2271005,106.8327166,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d-6.2271005!4d106.8327166",
      });
    expect(geoUrl.status).toBe(200);
    expect(geoUrl.body.origin.label).toBe("XL Center");
    expect(geoUrl.body.origin.lat).toBeCloseTo(-6.2271005, 5);

    // Geocode from text query (via scraper service)
    const geoText = await request(app)
      .post("/api/kos/geocode")
      .send({ query: "Tebet Jakarta" });
    expect(geoText.status).toBe(200);
    expect(geoText.body.origin.label).toBe("Mock Tebet Jakarta");

    // Detail endpoint
    const detailRes = await request(app)
      .post("/api/kos/detail")
      .send({ url: "https://www.google.com/maps/place/Kos+Mock", limit: 5 });
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.reviews.reviews).toHaveLength(1);

    const badDetail = await request(app)
      .post("/api/kos/detail")
      .send({ url: "javascript:alert(1)" });
    expect(badDetail.status).toBe(400);

    // Export Markdown & JSON with exposed Content-Disposition header for cross-origin client
    const item = makeItem({ id: "e1", name: "Kos Export", phone: "08123456789" });
    const exportMd = await request(app)
      .post("/api/kos/export")
      .set("Origin", "http://localhost:3000")
      .send({
        items: [item],
        origin: { label: "XL Smart Tower", lat: -6.2271, lng: 106.8327 },
        maxDistance: 3000,
        format: "md",
      });
    expect(exportMd.status).toBe(200);
    expect(exportMd.headers["content-disposition"]).toContain(".md");
    expect(exportMd.headers["access-control-expose-headers"]).toContain(
      "Content-Disposition",
    );
    expect(exportMd.text).toContain("Kos Export");

    const exportJson = await request(app)
      .post("/api/kos/export")
      .send({
        items: [item],
        origin: { label: "XL Smart Tower", lat: -6.2271, lng: 106.8327 },
        maxDistance: 3000,
        format: "json",
      });
    expect(exportJson.status).toBe(200);
    expect(exportJson.headers["content-disposition"]).toContain(".json");
    expect(JSON.parse(exportJson.text).total).toBe(1);

    // CORS block for unauthorized origin
    const blocked = await request(app)
      .get("/health")
      .set("Origin", "https://evil.example.com");
    expect(blocked.status).toBe(403);
  });
});
