import { describe, expect, it } from "vitest";
import {
  isWakeableHttpStatus,
  parseHealthPayload,
} from "../use-server-status.js";

describe("server status helpers", () => {
  it("detects valid /health responses", () => {
    expect(
      parseHealthPayload(
        200,
        {
          status: "ok",
          service: "kost-finder-server",
          activeJobs: 1,
          queuedJobs: 2,
          providers: {
            defaultProvider: "gmaps_api",
            providers: {
              gmaps_api: { id: "gmaps_api", available: true },
              scraper: { id: "scraper", available: true },
            },
          },
        },
        42,
      ),
    ).toEqual({
      status: "ok",
      service: "kost-finder-server",
      activeJobs: 1,
      queuedJobs: 2,
      latencyMs: 42,
      providers: {
        defaultProvider: "gmaps_api",
        providers: {
          gmaps_api: { id: "gmaps_api", available: true },
          scraper: { id: "scraper", available: true },
        },
      },
    });
  });

  it("rejects non-2xx or invalid /health payloads", () => {
    expect(parseHealthPayload(503, { status: "ok" }, 10)).toBeNull();
    expect(parseHealthPayload(200, { status: "starting" }, 10)).toBeNull();
    expect(parseHealthPayload(200, null, 10)).toBeNull();
  });

  it("identifies cold-start HTTP status codes as wakeable", () => {
    expect(isWakeableHttpStatus(502)).toBe(true);
    expect(isWakeableHttpStatus(503)).toBe(true);
    expect(isWakeableHttpStatus(504)).toBe(true);
    expect(isWakeableHttpStatus(200)).toBe(false);
    expect(isWakeableHttpStatus(400)).toBe(false);
  });
});
