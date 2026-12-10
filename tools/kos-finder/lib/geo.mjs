/** Geometry and distance formatting utilities. */

/** Compute distance between two coordinates in meters using the haversine formula. */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Format distance as `"850 m"` or `"1.24 km"`. */
export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "-";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/** Returns true if a coordinate lies inside the given bounding box. */
export function inBbox(lat, lng, bbox) {
  return (
    lat <= bbox.north &&
    lat >= bbox.south &&
    lng >= bbox.west &&
    lng <= bbox.east
  );
}
