import { describe, expect, it } from "vitest";
import { buildSearchZones, haversineMeters } from "../index.js";

describe("Google Places multi-point search grid", () => {
  const origin = { label: "XL Center", lat: -6.2271, lng: 106.8327 };

  it("returns 1 center zone when wideSearch is false or radius <= 1.5 km", () => {
    expect(buildSearchZones(origin, 5000, false)).toHaveLength(1);
    expect(buildSearchZones(origin, 1500, true)).toHaveLength(1);
    expect(buildSearchZones(origin, 1000, true)).toHaveLength(1);
  });

  it("splits wide-radius searches (> 1.5 km) into 5 overlapping cardinal zones", () => {
    const zones = buildSearchZones(origin, 5000, true);
    expect(zones.map((z) => z.label)).toEqual([
      "Pusat",
      "Utara",
      "Timur",
      "Selatan",
      "Barat",
    ]);

    const expectedOffset = Math.round(5000 * 0.55);
    for (const zone of zones.slice(1)) {
      const dist = haversineMeters(origin.lat, origin.lng, zone.lat, zone.lng);
      expect(Math.abs(dist - expectedOffset)).toBeLessThan(30);
      expect(zone.radius).toBe(expectedOffset);
    }

    expect(zones[1].lat).toBeGreaterThan(origin.lat);
    expect(zones[2].lng).toBeGreaterThan(origin.lng);
    expect(zones[3].lat).toBeLessThan(origin.lat);
    expect(zones[4].lng).toBeLessThan(origin.lng);
  });
});
