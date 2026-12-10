/**
 * Pure data builder for client-side PDF reports using already-fetched kos data.
 * Kept DOM-free so every formatting and filtering edge case is unit-testable.
 */
import type { KosItem, KosOrigin, KosReview } from "@kost-finder/shared";
import { buildExportSlug } from "./export-local";
import { formatDistance, formatRating } from "./format";
import {
  SORT_OPTIONS,
  computeKosStats,
  type KosFilterCriteria,
} from "./use-kos-filters";

export const PDF_LINK_LABELS = {
  WHATSAPP: "Chat WhatsApp",
  MAPS: "Buka Google Maps",
} as const;

/** Single Source of Truth for PDF report layout variants. */
export const PDF_LAYOUT = {
  DESKTOP: "desktop",
  MOBILE: "mobile",
} as const;

export type PdfLayout = (typeof PDF_LAYOUT)[keyof typeof PDF_LAYOUT];

export interface PdfExportInput {
  items: readonly KosItem[];
  totalCount?: number;
  origin: KosOrigin;
  maxDistance: number;
  layout?: PdfLayout;
  filters?: KosFilterCriteria;
  reviewCache?: Readonly<Record<string, KosReview[] | null>>;
  generatedAt?: Date;
}

export interface PdfLinkEntry {
  label: string;
  url: string;
}

export interface PdfTableRow {
  index: string;
  name: string;
  metaLine: string | null;
  hours: string | null;
  ratingInline: string | null;
  phone: string | null;
  address: string | null;
  plusCode: string | null;
  nameInfo: string;
  distance: string;
  rating: string;
  contact: string;
  addressAndLink: string;
  contactLinks: PdfLinkEntry[];
  whatsappUrl: string | null;
  website: PdfLinkEntry | null;
  mapsUrl: string | null;
}

export interface PdfReviewRow {
  kosName: string;
  author: string;
  rating: string;
  text: string;
}

export interface PdfDocumentModel {
  filename: string;
  title: string;
  generatedLabel: string;
  countBadge: string;
  originLine: string;
  filterSummary: string | null;
  stats: readonly { label: string; value: string }[];
  rows: PdfTableRow[];
  reviews: PdfReviewRow[];
}

const MAX_REVIEWS_PER_KOS = 5;

/** Normalize text to WinAnsi-safe Latin-1 characters for jsPDF built-in fonts. */
export function sanitizePdfText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u2605/g, "*")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .trim();
}

function formatWebsiteLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return sanitizePdfText(parsed.hostname.replace(/^www\./, ""));
  } catch {
    return "Website";
  }
}

function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Build a concise summary of active toolbar filters, or null if unfiltered. */
export function buildActiveFilterSummary(
  filters?: KosFilterCriteria,
): string | null {
  if (!filters) return null;
  const parts: string[] = [];
  const keyword = sanitizePdfText(filters.text);
  if (keyword) parts.push(`Kata kunci "${keyword}"`);
  if (filters.onlyWhatsApp) parts.push("Ada WhatsApp");
  if (filters.onlyPhone) parts.push("Ada telepon");
  if (filters.minRating > 0) {
    parts.push(`Rating >= ${formatRating(filters.minRating)}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

function buildRow(item: KosItem, index: number): PdfTableRow {
  const name = sanitizePdfText(item.name) || "Tanpa nama";
  const nameLines = [name];
  const metaTags = [
    sanitizePdfText(item.category),
    item.priceRange ? `Harga: ${sanitizePdfText(item.priceRange)}` : "",
    item.photoCount ? sanitizePdfText(item.photoCount) : "",
  ].filter(Boolean);
  const metaLine = metaTags.length > 0 ? metaTags.join(" · ") : null;
  const hours = sanitizePdfText(item.hours) || null;
  if (metaLine) nameLines.push(metaLine);
  if (hours) nameLines.push(`Jam: ${hours}`);

  const ratingInline = item.rating
    ? `${formatRating(item.rating)} / 5${item.reviewCount ? ` (${item.reviewCount} ulasan)` : ""}`
    : null;
  const rating = item.rating
    ? `${formatRating(item.rating)} / 5${item.reviewCount ? `\n(${item.reviewCount} ulasan)` : ""}`
    : "-";

  const contactLines: string[] = [];
  const contactLinks: PdfLinkEntry[] = [];
  const phone = sanitizePdfText(item.phone) || null;
  if (phone) contactLines.push(phone);
  const whatsappUrl = item.whatsappLink?.trim() || null;
  if (whatsappUrl) {
    contactLines.push(PDF_LINK_LABELS.WHATSAPP);
    contactLinks.push({ label: PDF_LINK_LABELS.WHATSAPP, url: whatsappUrl });
  }
  let website: PdfLinkEntry | null = null;
  if (item.website) {
    const label = formatWebsiteLabel(item.website);
    website = { label, url: item.website };
    contactLines.push(label);
    contactLinks.push(website);
  }

  const addressLines: string[] = [];
  const address = sanitizePdfText(item.address) || null;
  const rawPlusCode = sanitizePdfText(item.plusCode) || null;
  const plusCode =
    rawPlusCode && (!address || !address.includes(rawPlusCode))
      ? rawPlusCode
      : null;
  if (address) addressLines.push(address);
  if (plusCode) addressLines.push(`Plus Code: ${plusCode}`);
  const mapsUrl = item.url?.trim() || null;
  if (mapsUrl) addressLines.push(PDF_LINK_LABELS.MAPS);

  return {
    index: String(index + 1),
    name,
    metaLine,
    hours,
    ratingInline,
    phone,
    address,
    plusCode,
    nameInfo: nameLines.join("\n"),
    distance: formatDistance(item.distance),
    rating,
    contact: contactLines.length > 0 ? contactLines.join("\n") : "-",
    addressAndLink: addressLines.length > 0 ? addressLines.join("\n") : "-",
    contactLinks,
    whatsappUrl,
    website,
    mapsUrl,
  };
}

function collectFetchedReviews(
  items: readonly KosItem[],
  reviewCache?: Readonly<Record<string, KosReview[] | null>>,
): PdfReviewRow[] {
  const rows: PdfReviewRow[] = [];
  for (const item of items) {
    const cached = reviewCache?.[item.id];
    const source = cached && cached.length > 0 ? cached : item.reviews;
    if (!source || source.length === 0) continue;

    for (const review of source.slice(0, MAX_REVIEWS_PER_KOS)) {
      const text = sanitizePdfText(review.text);
      if (!text) continue;
      const authorParts = [
        sanitizePdfText(review.author) || "Anonim",
        sanitizePdfText(review.date),
      ].filter(Boolean);
      rows.push({
        kosName: sanitizePdfText(item.name) || "Tanpa nama",
        author: authorParts.join("\n"),
        rating: review.rating ? `${formatRating(review.rating)} / 5` : "-",
        text,
      });
    }
  }
  return rows;
}

/** Build the complete PDF document model from already-fetched client state. */
export function buildPdfDocumentModel(input: PdfExportInput): PdfDocumentModel {
  const now = input.generatedAt ?? new Date();
  const slug = buildExportSlug(input.origin.label || "kos");
  const stamp = now.toISOString().slice(0, 10);
  const totalCount = input.totalCount ?? input.items.length;
  const shownCount = input.items.length;
  const sortLabel =
    SORT_OPTIONS.find((opt) => opt.value === input.filters?.sort)?.label ??
    "Terdekat";
  const computed = computeKosStats(input.items);

  const originLabel = sanitizePdfText(input.origin.label) || "Lokasi pilihan";
  const coords = `${input.origin.lat.toFixed(5)}, ${input.origin.lng.toFixed(5)}`;

  const isMobile = input.layout === PDF_LAYOUT.MOBILE;

  return {
    filename: `kos-${slug}-${stamp}${isMobile ? "-mobile" : ""}.pdf`,
    title: `Daftar Kosan Dekat ${originLabel}`,
    generatedLabel: formatTimestamp(now),
    countBadge:
      shownCount < totalCount
        ? `${shownCount} dari ${totalCount} kosan`
        : `${shownCount} kosan`,
    originLine: `Titik acuan: ${originLabel} (${coords}) · Radius maks: ${formatDistance(input.maxDistance)} · Urut: ${sortLabel}`,
    filterSummary: buildActiveFilterSummary(input.filters),
    stats: [
      { label: "Ditampilkan", value: String(shownCount) },
      { label: "Ada WhatsApp", value: String(computed.withWa) },
      { label: "Ada Telepon", value: String(computed.withPhone) },
      {
        label: "Rata-rata Rating",
        value: computed.avgRating ? `${formatRating(computed.avgRating)} / 5` : "-",
      },
    ],
    rows: input.items.map(buildRow),
    reviews: collectFetchedReviews(input.items, input.reviewCache),
  };
}
