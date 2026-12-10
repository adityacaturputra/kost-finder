/**
 * Hybrid geocoding:
 * 1) Google Maps (top result) — for named places and businesses.
 * 2) Nominatim/OpenStreetMap — for administrative regions (subdistricts, cities).
 */
const UA_NOMINATIM = "kos-finder/1.0 (personal project; local usage)";

/** Geocode a location query via Nominatim (OpenStreetMap). */
export async function nominatimGeocode(query) {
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
