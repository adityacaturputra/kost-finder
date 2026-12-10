import { describe, expect, it } from "vitest";
import type { KosItem, KosOrigin, KosReview } from "@kost-finder/shared";
import {
  PDF_LAYOUT,
  PDF_LINK_LABELS,
  buildActiveFilterSummary,
  buildPdfDocumentModel,
  sanitizePdfText,
} from "../export-pdf-data.js";
import { buildKosPdfDocument } from "../export-pdf.js";
import { SORT_KEY } from "../use-kos-filters.js";

const ORIGIN: KosOrigin = {
  label: "XL Center Jakarta",
  lat: -6.2271,
  lng: 106.8327,
};

function makeItem(
  overrides: Partial<KosItem> & { id: string; name: string },
): KosItem {
  return {
    url: `https://www.google.com/maps/place/${overrides.id}`,
    lat: -6.227,
    lng: 106.832,
    distance: 450,
    category: "Kos-kosan",
    phone: "0812-3456-7890",
    whatsapp: "6281234567890",
    whatsappLink: "https://wa.me/6281234567890",
    website: "https://www.mamikos.com/room/kos-melati",
    address: "Jl. Tebet Barat No. 12, Jakarta Selatan",
    rating: 4.7,
    reviewCount: 42,
    priceRange: "Rp1,5–2 jt",
    plusCode: "QRFM+53 Jakarta",
    hours: "Buka 24 jam",
    photoCount: "12 foto",
    reviews: null,
    enriched: true,
    waChecked: true,
    ...overrides,
  };
}

describe("client PDF export data builder", () => {
  it("sanitizes non-WinAnsi symbols and emojis cleanly", () => {
    expect(sanitizePdfText("Kos ★ Melati ≥ 4,5 — Dekat MRT 📍")).toBe(
      "Kos * Melati >= 4,5 - Dekat MRT",
    );
    expect(sanitizePdfText(null)).toBe("");
  });

  it("summarizes active filters and returns null when unfiltered", () => {
    expect(
      buildActiveFilterSummary({
        text: "",
        sort: SORT_KEY.DISTANCE,
        onlyWhatsApp: false,
        onlyPhone: false,
        minRating: 0,
      }),
    ).toBeNull();

    expect(
      buildActiveFilterSummary({
        text: "tebet",
        sort: SORT_KEY.RATING,
        onlyWhatsApp: true,
        onlyPhone: true,
        minRating: 4.5,
      }),
    ).toBe('Kata kunci "tebet" · Ada WhatsApp · Ada telepon · Rating >= 4,5');
  });

  it("maps already-fetched fields, links, filter counts, and cached reviews", () => {
    const items = [
      makeItem({ id: "1", name: "Kos Melati" }),
      makeItem({
        id: "2",
        name: "Kos Mawar",
        distance: 1350,
        phone: null,
        whatsapp: null,
        whatsappLink: null,
        website: null,
        rating: null,
        reviewCount: null,
        priceRange: null,
        hours: null,
        photoCount: null,
        plusCode: null,
      }),
    ];

    const reviewCache: Record<string, KosReview[] | null> = {
      "1": [
        {
          author: "Budi",
          rating: 5,
          date: "2 minggu lalu",
          meta: null,
          text: "Kamar bersih, Wi-Fi kencang, lokasi strategis.",
        },
      ],
    };

    const model = buildPdfDocumentModel({
      items,
      totalCount: 10,
      origin: ORIGIN,
      maxDistance: 3000,
      filters: {
        text: "tebet",
        sort: SORT_KEY.RATING,
        onlyWhatsApp: false,
        onlyPhone: false,
        minRating: 4,
      },
      reviewCache,
      generatedAt: new Date("2026-12-10T03:30:00.000Z"),
    });

    expect(model.filename).toBe("kos-xl-center-jakarta-2026-12-10.pdf");
    expect(model.countBadge).toBe("2 dari 10 kosan");
    expect(model.filterSummary).toBe('Kata kunci "tebet" · Rating >= 4,0');
    expect(model.rows).toHaveLength(2);
    expect(model.rows[0].nameInfo).toContain("Kos Melati");
    expect(model.rows[0].nameInfo).toContain("Harga: Rp1,5-2 jt");
    expect(model.rows[0].nameInfo).toContain("Jam: Buka 24 jam");
    expect(model.rows[0].contactLinks).toEqual([
      { label: PDF_LINK_LABELS.WHATSAPP, url: "https://wa.me/6281234567890" },
      { label: "mamikos.com", url: "https://www.mamikos.com/room/kos-melati" },
    ]);
    expect(model.rows[0].mapsUrl).toBe("https://www.google.com/maps/place/1");
    expect(model.rows[1].contact).toBe("-");
    expect(model.rows[1].rating).toBe("-");
    expect(model.reviews).toHaveLength(1);
    expect(model.reviews[0].kosName).toBe("Kos Melati");
    expect(model.reviews[0].text).toContain("Kamar bersih");
  });

  it("builds a valid multi-section PDF binary with jsPDF + AutoTable", async () => {
    const items = [
      makeItem({
        id: "1",
        name: "Kos Melati",
        reviews: [
          {
            author: "Sinta",
            rating: 4.5,
            date: "1 bulan lalu",
            meta: null,
            text: "Nyaman dan dekat halte TransJakarta.",
          },
        ],
      }),
    ];

    const { doc, filename } = await buildKosPdfDocument({
      items,
      origin: ORIGIN,
      maxDistance: 2000,
      generatedAt: new Date("2026-12-10T03:30:00.000Z"),
    });

    expect(filename).toBe("kos-xl-center-jakarta-2026-12-10.pdf");
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const pdfOutput = doc.output("datauristring");
    expect(pdfOutput.startsWith("data:application/pdf;filename=generated.pdf;base64,")).toBe(
      true,
    );
    const rawHeader = Buffer.from(pdfOutput.split(",")[1] ?? "", "base64")
      .subarray(0, 5)
      .toString("ascii");
    expect(rawHeader).toBe("%PDF-");
  });

  it("keeps rows intact across page breaks and attaches clickable Maps & WA links for every item", async () => {
    const items = Array.from({ length: 18 }, (_, i) =>
      makeItem({
        id: `kos-${i + 1}`,
        name: `KOST KARBELA SELATAN NO.${i + 1}, SETIABUDI / KOST NAYAN RESIDENCE`,
        address: `Jl. Karbela Sel. No.${i + 1}, RT.2/RW.4, Kuningan, Karet Kuningan, Kecamatan Setiabudi, Kota Jakarta Selatan, DKI Jakarta 12920`,
        plusCode: `QRMG+PR${i + 1} Karet Kuningan, Kota Jakarta Selatan`,
        url: `https://www.google.com/maps/place/kos-${i + 1}`,
        whatsappLink: `https://wa.me/6281200000${i + 1}`,
      }),
    );

    const { doc } = await buildKosPdfDocument({
      items,
      origin: ORIGIN,
      maxDistance: 2000,
      generatedAt: new Date("2026-12-10T03:30:00.000Z"),
    });

    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    const pdfRaw = doc.output("datauristring");
    const pdfText = Buffer.from(pdfRaw.split(",")[1] ?? "", "base64").toString("latin1");

    for (const item of items) {
      expect(pdfText).toContain(`/URI (${item.url})`);
      expect(pdfText).toContain(`/URI (${item.whatsappLink})`);
    }
  });

  it("builds a mobile portrait card PDF with -mobile filename and clickable links across pages", async () => {
    const items = Array.from({ length: 8 }, (_, i) =>
      makeItem({
        id: `m-${i + 1}`,
        name: `Kos Mobile Friendly #${i + 1}`,
        url: `https://www.google.com/maps/place/m-${i + 1}`,
        whatsappLink: `https://wa.me/6281300000${i + 1}`,
        website: i === 0 ? "https://www.mamikos.com/room/m-1" : null,
        reviews:
          i === 0
            ? [
                {
                  author: "Rina",
                  rating: 4.8,
                  date: "3 hari lalu",
                  meta: null,
                  text: "Lokasi dekat stasiun dan bersih.",
                },
              ]
            : null,
      }),
    );

    const { doc, filename } = await buildKosPdfDocument({
      items,
      origin: ORIGIN,
      maxDistance: 2500,
      layout: PDF_LAYOUT.MOBILE,
      generatedAt: new Date("2026-12-10T03:30:00.000Z"),
    });

    expect(filename).toBe("kos-xl-center-jakarta-2026-12-10-mobile.pdf");
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    expect(Math.round(pageWidth)).toBe(120);
    expect(Math.round(pageHeight)).toBe(213);
    expect(pageHeight).toBeGreaterThan(pageWidth);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);

    const pdfRaw = doc.output("datauristring");
    const pdfText = Buffer.from(pdfRaw.split(",")[1] ?? "", "base64").toString("latin1");
    for (const item of items) {
      expect(pdfText).toContain(`/URI (${item.url})`);
      expect(pdfText).toContain(`/URI (${item.whatsappLink})`);
    }
    expect(pdfText).toContain("/URI (https://www.mamikos.com/room/m-1)");
  });
});
