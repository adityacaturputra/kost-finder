import { describe, expect, it } from "vitest";
import { EXPORT_FORMAT, KOS_SSE_EVENT } from "@kost-finder/shared";
import { isOriginAllowed, parseFrontendOrigins } from "../lib/cors.js";
import { isEnvFlagEnabled, parseEnvInt } from "../lib/env.js";
import {
  parseCreateJobBody,
  parseDetailBody,
  parseExportBody,
  parseOriginFromMapsUrl,
} from "../lib/kos-validators.js";
import { isTerminalSseEvent, parseLastEventId } from "../lib/sse.js";

describe("server env and CORS helpers", () => {
  it("parses env integers with clamping and flags safely", () => {
    expect(parseEnvInt("4", 2, 1, 10)).toBe(4);
    expect(parseEnvInt("99", 2, 1, 10)).toBe(10);
    expect(parseEnvInt("invalid", 2, 1, 10)).toBe(2);
    expect(parseEnvInt("", 2, 1, 10)).toBe(2);
    expect(isEnvFlagEnabled("1")).toBe(true);
    expect(isEnvFlagEnabled("true")).toBe(true);
    expect(isEnvFlagEnabled("0")).toBe(false);
  });

  it("matches exact and wildcard frontend origins", () => {
    const origins = parseFrontendOrigins({
      FRONTEND_ORIGINS: "https://app.vercel.app/, https://app-*.vercel.app",
    });
    expect(origins).toEqual([
      "https://app.vercel.app",
      "https://app-*.vercel.app",
    ]);
    expect(isOriginAllowed("https://app.vercel.app/", origins)).toBe(true);
    expect(isOriginAllowed("https://app-pr-12.vercel.app", origins)).toBe(true);
    expect(isOriginAllowed("https://evil.example.com", origins)).toBe(false);
  });
});

describe("server validators and SSE helpers", () => {
  it("validates create job and detail request payloads", () => {
    expect(parseCreateJobBody({}).ok).toBe(false);
    const valid = parseCreateJobBody({
      origin: { label: "Tebet", lat: -6.22, lng: 106.85 },
      maxDistance: 999_999,
      queries: [" kos ", ""],
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.maxDistance).toBe(50_000);
      expect(valid.data.queries).toEqual(["kos"]);
    }

    expect(parseDetailBody({ url: "not-a-url" }).ok).toBe(false);
    const detail = parseDetailBody({
      url: "https://www.google.com/maps/place/Test",
      limit: 50,
    });
    expect(detail).toEqual({
      ok: true,
      data: {
        url: "https://www.google.com/maps/place/Test",
        placeId: undefined,
        limit: 20,
        provider: undefined,
      },
    });
    const detailByPlaceId = parseDetailBody({
      placeId: "ChIJ-123",
      provider: "gmaps_api",
    });
    expect(detailByPlaceId).toEqual({
      ok: true,
      data: {
        url: undefined,
        placeId: "ChIJ-123",
        limit: 8,
        provider: "gmaps_api",
      },
    });
  });

  it("parses coordinates from Google Maps URLs and validates export payloads", () => {
    const origin = parseOriginFromMapsUrl(
      "https://www.google.com/maps/place/XL+Tower/@-6.2271,106.8327,17z",
    );
    expect(origin).toEqual({ label: "XL Tower", lat: -6.2271, lng: 106.8327 });
    expect(parseOriginFromMapsUrl("Tebet Jakarta")).toBeNull();

    expect(parseExportBody({ items: [] }).ok).toBe(false);
    const parsedExport = parseExportBody({
      items: [{ id: "1" }],
      format: EXPORT_FORMAT.JSON,
    });
    expect(parsedExport.ok).toBe(true);
    if (parsedExport.ok) {
      expect(parsedExport.data.format).toBe(EXPORT_FORMAT.JSON);
    }
  });

  it("parses Last-Event-ID headers and identifies terminal SSE events", () => {
    expect(parseLastEventId("42")).toBe(42);
    expect(parseLastEventId("abc")).toBeUndefined();
    expect(parseLastEventId(undefined)).toBeUndefined();
    expect(isTerminalSseEvent(KOS_SSE_EVENT.DONE)).toBe(true);
    expect(isTerminalSseEvent(KOS_SSE_EVENT.JOB_ERROR)).toBe(true);
    expect(isTerminalSseEvent(KOS_SSE_EVENT.CANCELLED)).toBe(true);
    expect(isTerminalSseEvent(KOS_SSE_EVENT.ITEM)).toBe(false);
  });
});
