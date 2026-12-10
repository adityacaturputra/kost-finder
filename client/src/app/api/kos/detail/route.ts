import { KOS_PROVIDER } from "@kost-finder/shared";
import {
  getNextGmapsService,
  toRouteErrorMessage,
} from "@/lib/server/gmaps-service";

export const dynamic = "force-dynamic";

/** Fetch place details and up to 5 Google reviews via Next.js + Google Places API. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const url = String(body.url ?? "").trim();
    const placeId = String(body.placeId ?? "").trim();
    const hasValidUrl = /^https?:\/\//i.test(url);

    if (!hasValidUrl && !placeId) {
      return Response.json(
        { success: false, error: "url atau placeId tidak valid." },
        { status: 400 },
      );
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

    const rawLimit = Number(body.limit ?? 8);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.floor(rawLimit), 1), 20)
      : 8;

    const { details, reviews } = await service.fetchDetail(
      {
        url: hasValidUrl ? url : undefined,
        placeId: placeId || undefined,
        limit,
      },
      request.signal,
    );

    return Response.json({
      success: true,
      provider: KOS_PROVIDER.GMAPS_API,
      details,
      reviews,
    });
  } catch (error) {
    return Response.json(
      { success: false, error: toRouteErrorMessage(error) },
      { status: 500 },
    );
  }
}
