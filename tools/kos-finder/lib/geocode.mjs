/**
 * Hybrid geocoding:
 * 1) Google Maps (top result) — for named places and businesses.
 * 2) Nominatim/OpenStreetMap — for administrative regions (subdistricts, cities).
 */
const UA_NOMINATIM = "kos-finder/1.0 (personal project; local usage)";

/**
 * Strip Indonesian RT/RW and building-number noise that often causes OSM/Nominatim
 * lookups to return zero matches on full street addresses.
 */
export function simplifyIndonesianAddress(query) {
  const cleaned = String(query || "")
    .replace(/\bRT\.?\s*\d+\s*\/?\s*RW\.?\s*\d+\b/gi, "")
    .replace(/\bNo\.?\s*[A-Za-z0-9/-]+\b/gi, "")
    .replace(/\s*,\s*,+/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/^,\s*|,\s*$/g, "")
    .trim();
  return cleaned && cleaned !== String(query || "").trim() ? cleaned : null;
}

async function queryNominatimOnce(query) {
  const url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=id&q=" +
    encodeURIComponent(query);

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": UA_NOMINATIM,
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
    });
    if (!response.ok) return null;
    const data = await response.json();
    const first = Array.isArray(data) ? data[0] : null;
    if (!first) return null;

    return {
      label: first.display_name
        ? String(first.display_name).split(",").slice(0, 3).join(", ")
        : query,
      lat: Number(first.lat),
      lng: Number(first.lon),
      url: `https://www.google.com/maps/@${first.lat},${first.lon},15z`,
      address: first.display_name ?? null,
    };
  } catch {
    return null;
  }
}

/** Geocode a location query via Nominatim (OpenStreetMap), with Indonesian address cleanup fallback. */
export async function nominatimGeocode(query) {
  const direct = await queryNominatimOnce(query);
  if (direct) return direct;

  const simplified = simplifyIndonesianAddress(query);
  if (!simplified) return null;
  return queryNominatimOnce(simplified);
}
