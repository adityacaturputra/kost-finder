/** Static sample data for UI previews without scraping (served at /demo). */
import {
  KOS_JOB_STATUS,
  type KosItem,
  type KosJob,
  type KosOrigin,
  type KosReview,
} from "@kost-finder/shared";

export const DEMO_ORIGIN: KosOrigin = {
  label: "Demo — XL Smart Tower / XL Center",
  lat: -6.2271005,
  lng: 106.8327166,
};

export const DEMO_REVIEWS: KosReview[] = [
  {
    author: "Salim Idrus",
    rating: 5,
    date: "4 bulan lalu",
    meta: "Local Guide · 60 ulasan",
    text: "Kos bersih, air lancar, dan lokasi dekat dengan kantor. Penjaga kosnya ramah.",
  },
  {
    author: "Carene Miltea",
    rating: 4,
    date: "2 bulan lalu",
    meta: "2 ulasan",
    text: "Kamar nyaman dan wangi. Parkir motor agak sempit saat malam.",
  },
];

function item(partial: Partial<KosItem> & { id: string; name: string }): KosItem {
  return {
    url: "https://www.google.com/maps",
    lat: -6.2271,
    lng: 106.8327,
    distance: 0,
    category: "Kos-kosan",
    phone: null,
    whatsapp: null,
    whatsappLink: null,
    website: null,
    address: null,
    rating: null,
    reviewCount: null,
    priceRange: null,
    plusCode: null,
    hours: null,
    photoCount: null,
    reviews: null,
    enriched: true,
    waChecked: true,
    ...partial,
  };
}

/** Ready-to-use job object for demo mode (no scraping required). */
export function makeDemoJob(): KosJob {
  return {
    id: "demo",
    createdAt: 0,
    status: KOS_JOB_STATUS.DONE,
    origin: DEMO_ORIGIN,
    maxDistance: 3000,
    queries: ["kos"],
    progress: {
      phase: KOS_JOB_STATUS.DONE,
      message: "Data contoh (demo)",
      done: DEMO_ITEMS.length,
      total: DEMO_ITEMS.length,
    },
    items: DEMO_ITEMS,
    log: ["Mode demo: data contoh statis, bukan hasil scraping"],
  };
}

export const DEMO_ITEMS: KosItem[] = [
  item({
    id: "demo-1",
    name: "Kost Sweet Home 89 (contoh)",
    distance: 301,
    phone: "085774141417",
    whatsappLink: "https://wa.me/6285774141417",
    address:
      "Jl. H. R. Rasuna Said Jl. Yayasan RPI No.89, RT.7/RW.4, Kuningan Tim., Kecamatan Setiabudi, Jakarta Selatan",
    rating: 4.7,
    reviewCount: 21,
    priceRange: "Rp 150.000 – 250.000",
    plusCode: "QRCM+GX Kuningan Tim.",
    hours: "Buka 24 jam",
    photoCount: "14",
  }),
  item({
    id: "demo-2",
    name: "Kos Mpok Nur (contoh)",
    distance: 331,
    address:
      "Jln Jambu No.4, RT.7/RW.4, Kuningan Tim., Kecamatan Setiabudi, Jakarta Selatan",
    rating: 4.2,
    reviewCount: 8,
    category: "Rumah kos",
  }),
  item({
    id: "demo-3",
    name: "Kosan HMF RPI (contoh)",
    distance: 332,
    phone: "089662214757",
    whatsappLink: "https://wa.me/6289662214757",
    address: "Jl. Yayasan RPI No.10, RT.2/RW.4, Kuningan Tim., Jakarta Selatan",
    rating: 4.9,
    reviewCount: 43,
    website: "https://mamikos.com",
    photoCount: "31",
  }),
  item({
    id: "demo-4",
    name: "Kost Putri Melati Tebet (contoh)",
    distance: 1240,
    phone: "081111812177",
    whatsappLink: "https://wa.me/6281111812177",
    address: "Jl. Tebet Barat Dalam No.12, Tebet Bar., Kec. Tebet, Jakarta Selatan",
    rating: 4.4,
    reviewCount: 12,
    hours: "Tutup ⋅ Buka 08.00",
  }),
  item({
    id: "demo-5",
    name: "Kos Tanpa Kontak (contoh)",
    distance: 2480,
    address: "Jl. Menteng Dalam No.7, Kec. Tebet, Jakarta Selatan",
    category: "Penginapan",
  }),
];
