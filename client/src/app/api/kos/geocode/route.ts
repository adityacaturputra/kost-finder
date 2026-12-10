import { KOS_PROVIDER, parseOriginFromMapsUrl } from "@kost-finder/shared";
import {
  getNextGmapsService,
  toRouteErrorMessage,
} from "@/lib/server/gmaps-service";

export const dynamic = "force-dynamic";

/** Resolve a place name or Google Maps URL into coordinates via Next.js + Google Places API. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const query = String(body.query ?? "").trim();
    if (!query) {
      return Response.json(
        { success: false, error: "Query tempat wajib diisi." },
        { status: 400 },
      );
    }

    const directOrigin = parseOriginFromMapsUrl(query);
    if (directOrigin) {
      return Response.json({
        success: true,
        provider: KOS_PROVIDER.GMAPS_API,
        origin: directOrigin,
      });
    }

    const service = getNextGmapsService();
    if (!service) {
      return Response.json(
        {
          success: false,
          error: "GMAPS_API_KEY belum dikonfigurasi di Next.js server.",
        },
        { status: 400 },
      );
    }

    const found = await service.geocode(query, request.signal);
    if (!found) {
      return Response.json(
        { success: false, error: "Tempat tidak ditemukan di Google Maps." },
        { status: 404 },
      );
    }

    return Response.json({
      success: true,
      provider: KOS_PROVIDER.GMAPS_API,
      origin: {
        label: found.label,
        lat: found.lat,
        lng: found.lng,
        address: found.address,
      },
    });
  } catch (error) {
    return Response.json(
      { success: false, error: toRouteErrorMessage(error) },
      { status: 500 },
    );
  }
}
