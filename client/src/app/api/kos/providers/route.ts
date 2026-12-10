import { getNextGmapsAvailability } from "@/lib/server/gmaps-service";

export const dynamic = "force-dynamic";

/** Report whether the Next.js server runtime has `GMAPS_API_KEY` configured. */
export async function GET() {
  return Response.json(
    {
      success: true,
      provider: getNextGmapsAvailability(),
    },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
