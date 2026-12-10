import { describe, expect, it } from "vitest";
import { GoogleMapsBlockedError } from "../lib/browser-launch.mjs";
import { parseCliArgs } from "../lib/cli-args.mjs";
import { sleep, withTimeout } from "../lib/constants.mjs";
import {
  cleanPlaceUrl,
  coordsFromUrl,
  looksLikeKos,
  normalizePhone,
} from "../lib/extract.mjs";
import { simplifyIndonesianAddress } from "../lib/geocode.mjs";
import { createKosItem, mergeCardIntoItem, serializeItem } from "../lib/item-model.mjs";
import { normalizePlaceDetails } from "../lib/maps-place.mjs";
import { dedupeReviews } from "../lib/maps-reviews.mjs";
import { mapRawCards } from "../lib/maps-search.mjs";

describe("tools/kos-finder pure utilities", () => {
  it("resolves sleep early when AbortSignal is aborted", async () => {
    const controller = new AbortController();
    const start = Date.now();
    setTimeout(() => controller.abort(), 20);
    await sleep(5_000, controller.signal);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  it("returns fallback cleanly on withTimeout without unhandled rejection", async () => {
    const slow = new Promise((resolve) => setTimeout(() => resolve("late"), 500));
    expect(await withTimeout(slow, 15, "fallback")).toBe("fallback");

    const failing = Promise.reject(new Error("boom"));
    expect(await withTimeout(failing, 100, "safe")).toBe("safe");
  });

  it("parses valid CLI args and rejects missing or malformed values", () => {
    const parsed = parseCliArgs(
      ["--origin", "-6.2,106.8", "--max-distance", "3000", "--queries", "kos, kost"],
      { warn: () => {} },
    );
    expect(parsed.origin).toMatchObject({ lat: -6.2, lng: 106.8 });
    expect(parsed.maxDistance).toBe(3000);
    expect(parsed.queries).toEqual(["kos", "kost"]);

    expect(() => parseCliArgs(["--origin"])).toThrow(/membutuhkan nilai/);
    expect(() => parseCliArgs(["--origin", "abc"])).toThrow(/lat,lng/);
    expect(() => parseCliArgs(["--max-distance", "abc"])).toThrow(/angka valid/);
  });

  it("maps feed cards, normalizes place details, and dedupes reviews", () => {
    const [card] = mapRawCards([
      {
        name: "Kos Melati 89",
        url: "https://www.google.com/maps/place/Kos+Melati/@-6.22,106.83,17z?authuser=0",
        cardText: "Kos Melati 89\n4,7(21)\nRumah kos · Jl. Tebet No. 5\n0812-3456-7890",
      },
    ]);
    expect(card.rating).toBe(4.7);
    expect(card.reviewCount).toBe(21);
    expect(card.phone).toBe("081234567890");

    const details = normalizePlaceDetails({
      name: "Kos Melati 89",
      phone: "+62 812-3456-7890",
      address: "Alamat: Jl. Tebet No. 5, Jakarta",
      website: "https://wa.me/6281234567890",
      plusCode: "Plus Codes: QRCM+GX",
      photoCount: "14 foto",
      rating: "4,8",
      reviewCount: "30 ulasan",
    });
    expect(details.phone).toBe("081234567890");
    expect(details.whatsapp).toBe("https://wa.me/6281234567890");
    expect(details.website).toBeNull();
    expect(details.address).toBe("Jl. Tebet No. 5, Jakarta");
    expect(details.photoCount).toBe("14");

    const unique = dedupeReviews([
      { author: "A", text: "Bagus", date: "1m" },
      { author: "A", text: "Bagus", date: "1m" },
      { author: null, text: null, date: "1m" },
    ]);
    expect(unique).toHaveLength(1);
  });

  it("merges cards into items and extracts coordinates/phones cleanly", () => {
    const item = createKosItem(
      { name: "Kos Mawar", url: "https://www.google.com/maps/place/Kos+Mawar/@-6.2,106.8,17z" },
      { lat: -6.2, lng: 106.8 },
      400,
    );
    expect(mergeCardIntoItem(item, { phone: "085712345678", rating: 4.5 })).toBe(true);
    expect(mergeCardIntoItem(item, { phone: "089999999999" })).toBe(false);
    const serialized = serializeItem(item);
    expect(serialized.whatsappLink).toBe("https://wa.me/6285712345678");
    expect(coordsFromUrl(item.url)).toEqual({ lat: -6.2, lng: 106.8 });
    expect(normalizePhone("+62 857-1234-5678")).toBe("085712345678");
    expect(looksLikeKos({ name: "Kos Putri Melati", category: "Rumah kos" })).toBe(true);
    expect(
      cleanPlaceUrl("https://maps.google.com/?cid=123456789&g_mp=abc"),
    ).toBe("https://maps.google.com/?cid=123456789");
    expect(
      cleanPlaceUrl("https://www.google.com/maps/place/?q=place_id:ChIJ123&entry=ttu"),
    ).toBe("https://www.google.com/maps/place/?q=place_id%3AChIJ123");
    expect(
      cleanPlaceUrl("https://www.google.com/maps/place/Kos+Mawar/@-6.2,106.8,17z?entry=ttu"),
    ).toBe("https://www.google.com/maps/place/Kos+Mawar/@-6.2,106.8,17z");
    expect(
      simplifyIndonesianAddress(
        "Jl. Anggrek III Buntu No.1, RT.19/RW.2, Kuningan, Karet Kuningan, Setiabudi",
      ),
    ).toBe("Jl. Anggrek III Buntu, Kuningan, Karet Kuningan, Setiabudi");
    expect(new GoogleMapsBlockedError().name).toBe("GoogleMapsBlockedError");
  });
});
