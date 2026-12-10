import { describe, expect, it } from "vitest";
import {
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  KOS_SSE_EVENT,
} from "@kost-finder/shared";
import { parseSseBuffer } from "../sse-stream.js";
import { mergeProvidersInfo } from "../use-next-providers.js";

describe("Next.js SSE stream parser", () => {
  it("parses multi-frame SSE chunks and preserves trailing partial frames", () => {
    const chunk = [
      'id: 1\nevent: log\ndata: {"line":"Mulai"}\n\n',
      'id: 2\nevent: progress\ndata: {"progress":{"phase":"search","message":"Cari"}}\n\n',
      'id: 3\nevent: log\ndata: {"line":"part',
    ].join("");

    const first = parseSseBuffer(chunk);
    expect(first.events).toHaveLength(2);
    expect(first.events[0]).toEqual({
      event: KOS_SSE_EVENT.LOG,
      data: { line: "Mulai" },
    });
    expect(first.remainder).toContain("id: 3");

    const second = parseSseBuffer(`${first.remainder}ial"}\n\n`);
    expect(second.events).toEqual([
      { event: KOS_SSE_EVENT.LOG, data: { line: "partial" } },
    ]);
    expect(second.remainder).toBe("");
  });
});

describe("mergeProvidersInfo", () => {
  it("prioritizes Next.js Google Maps API even when the Express server is offline", () => {
    const merged = mergeProvidersInfo(
      {
        id: KOS_PROVIDER.GMAPS_API,
        available: true,
        runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
      },
      undefined,
    );

    expect(merged?.defaultProvider).toBe(KOS_PROVIDER.GMAPS_API);
    expect(merged?.providers.gmaps_api).toEqual({
      id: KOS_PROVIDER.GMAPS_API,
      available: true,
      runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
    });
    expect(merged?.providers.scraper.runtime).toBe(KOS_PROVIDER_RUNTIME.SERVER);
  });

  it("falls back to Express server Google Maps API when Next.js has no key", () => {
    const merged = mergeProvidersInfo(
      {
        id: KOS_PROVIDER.GMAPS_API,
        available: false,
        runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
        reason: "No key in Next.js",
      },
      {
        defaultProvider: KOS_PROVIDER.GMAPS_API,
        providers: {
          gmaps_api: {
            id: KOS_PROVIDER.GMAPS_API,
            available: true,
            runtime: KOS_PROVIDER_RUNTIME.SERVER,
          },
          scraper: {
            id: KOS_PROVIDER.SCRAPER,
            available: true,
            runtime: KOS_PROVIDER_RUNTIME.SERVER,
          },
        },
      },
    );

    expect(merged?.defaultProvider).toBe(KOS_PROVIDER.GMAPS_API);
    expect(merged?.providers.gmaps_api.runtime).toBe(KOS_PROVIDER_RUNTIME.SERVER);
  });

  it("defaults to scraper when neither Next.js nor Express has GMAPS_API_KEY", () => {
    const merged = mergeProvidersInfo(
      {
        id: KOS_PROVIDER.GMAPS_API,
        available: false,
        runtime: KOS_PROVIDER_RUNTIME.NEXTJS,
        reason: "No key",
      },
      undefined,
    );

    expect(merged?.defaultProvider).toBe(KOS_PROVIDER.SCRAPER);
    expect(merged?.providers.gmaps_api.available).toBe(false);
  });
});
