/**
 * Adaptive multi-point search grid planner for Google Places API (New).
 * Splits wide-radius searches (> 1.5 km) into 5 overlapping circles
 * (Center + North/East/South/West) to overcome Google's per-query 60-result cap.
 */
import type { KosOrigin } from "../types.js";

export interface SearchZone {
  readonly label: string;
  readonly lat: number;
  readonly lng: number;
  readonly radius: number;
}

export const WIDE_SEARCH_MIN_RADIUS_METERS = 1500;
const METERS_PER_LAT_DEGREE = 111_320;
const MAX_PLACES_RADIUS_METERS = 50_000;

function offsetCoordinate(
  lat: number,
  lng: number,
  northMeters: number,
  eastMeters: number,
): { lat: number; lng: number } {
  const latRad = (lat * Math.PI) / 180;
  const metersPerLngDegree = Math.max(1, METERS_PER_LAT_DEGREE * Math.cos(latRad));
  return {
    lat: Number((lat + northMeters / METERS_PER_LAT_DEGREE).toFixed(6)),
    lng: Number((lng + eastMeters / metersPerLngDegree).toFixed(6)),
  };
}

/**
 * Build 1 center zone (standard mode) or 5 overlapping cardinal zones (wide search mode).
 */
export function buildSearchZones(
  origin: KosOrigin,
  maxDistance: number,
  wideSearch = false,
): SearchZone[] {
  const clampedRadius = Math.min(Math.max(Math.round(maxDistance), 200), MAX_PLACES_RADIUS_METERS);
  if (!wideSearch || clampedRadius <= WIDE_SEARCH_MIN_RADIUS_METERS) {
    return [{ label: "Pusat", lat: origin.lat, lng: origin.lng, radius: clampedRadius }];
  }

  const offsetMeters = Math.round(clampedRadius * 0.55);
  const subRadius = Math.min(
    MAX_PLACES_RADIUS_METERS,
    Math.max(500, Math.round(clampedRadius * 0.55)),
  );

  const north = offsetCoordinate(origin.lat, origin.lng, offsetMeters, 0);
  const east = offsetCoordinate(origin.lat, origin.lng, 0, offsetMeters);
  const south = offsetCoordinate(origin.lat, origin.lng, -offsetMeters, 0);
  const west = offsetCoordinate(origin.lat, origin.lng, 0, -offsetMeters);

  return [
    { label: "Pusat", lat: origin.lat, lng: origin.lng, radius: subRadius },
    { label: "Utara", lat: north.lat, lng: north.lng, radius: subRadius },
    { label: "Timur", lat: east.lat, lng: east.lng, radius: subRadius },
    { label: "Selatan", lat: south.lat, lng: south.lng, radius: subRadius },
    { label: "Barat", lat: west.lat, lng: west.lng, radius: subRadius },
  ];
}
