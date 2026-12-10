import {
  DEFAULT_QUERIES,
  EXPORT_FORMAT,
  isKosProviderId,
  type ExportFormat,
  type KosItem,
  type KosOrigin,
  type KosProviderId,
} from "@kost-finder/shared";
import { coordsFromUrl, renderMarkdown } from "./core.js";
import { HTTP_ERROR_MESSAGES } from "./http.js";
import type { CreateJobInput } from "./jobs.js";

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function parseOptionalProvider(
  raw: unknown,
): ValidationResult<KosProviderId | undefined> {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, data: undefined };
  }
  if (!isKosProviderId(raw)) {
    return { ok: false, error: HTTP_ERROR_MESSAGES.INVALID_PROVIDER };
  }
  return { ok: true, data: raw };
}

export function parseCreateJobBody(body: unknown): ValidationResult<CreateJobInput> {
  const record = asRecord(body);
  const rawOrigin = asRecord(record.origin);
  const lat = Number(rawOrigin.lat);
  const lng = Number(rawOrigin.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, error: HTTP_ERROR_MESSAGES.INVALID_ORIGIN };
  }

  const parsedProvider = parseOptionalProvider(record.provider);
  if (!parsedProvider.ok) return parsedProvider;

  const rawMaxDistance = Number(record.maxDistance ?? 5000);
  const maxDistance = Number.isFinite(rawMaxDistance)
    ? Math.min(Math.max(rawMaxDistance, 200), 50_000)
    : 5000;

  const queries = Array.isArray(record.queries)
    ? record.queries.map((q) => String(q).trim()).filter(Boolean)
    : DEFAULT_QUERIES;

  return {
    ok: true,
    data: {
      origin: {
        label: String(rawOrigin.label ?? "Lokasi kustom"),
        lat,
        lng,
      },
      maxDistance,
      queries: queries.length > 0 ? queries.slice(0, 15) : DEFAULT_QUERIES,
      provider: parsedProvider.data,
      wideSearch: Boolean(record.wideSearch),
    },
  };
}

export function parseGeocodeBody(
  body: unknown,
): ValidationResult<{ query: string; provider?: KosProviderId }> {
  const record = asRecord(body);
  const query = String(record.query ?? "").trim();
  if (!query) {
    return { ok: false, error: HTTP_ERROR_MESSAGES.QUERY_REQUIRED };
  }

  const parsedProvider = parseOptionalProvider(record.provider);
  if (!parsedProvider.ok) return parsedProvider;

  return { ok: true, data: { query, provider: parsedProvider.data } };
}

/** Extract an origin directly from a Google Maps URL without launching Puppeteer. */
export function parseOriginFromMapsUrl(query: string): KosOrigin | null {
  if (!/^https?:\/\//i.test(query)) return null;
  const coords = coordsFromUrl(query);
  if (!coords) return null;
  const labelMatch = query.match(/\/maps\/place\/([^/@?]+)/);
  return {
    label: labelMatch
      ? decodeURIComponent(labelMatch[1].replace(/\+/g, " "))
      : "Lokasi dari URL",
    lat: coords.lat,
    lng: coords.lng,
  };
}

export function parseDetailBody(
  body: unknown,
): ValidationResult<{
  url?: string;
  placeId?: string;
  limit: number;
  provider?: KosProviderId;
}> {
  const record = asRecord(body);
  const url = String(record.url ?? "").trim();
  const placeId = String(record.placeId ?? "").trim();
  const hasValidUrl = /^https?:\/\//i.test(url);

  if (!hasValidUrl && !placeId) {
    return { ok: false, error: HTTP_ERROR_MESSAGES.INVALID_URL };
  }

  const parsedProvider = parseOptionalProvider(record.provider);
  if (!parsedProvider.ok) return parsedProvider;

  const rawLimit = Number(record.limit ?? 8);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.floor(rawLimit), 1), 20)
    : 8;

  return {
    ok: true,
    data: {
      url: hasValidUrl ? url : undefined,
      placeId: placeId || undefined,
      limit,
      provider: parsedProvider.data,
    },
  };
}

export interface ExportPayloadInput {
  items: KosItem[];
  format: ExportFormat;
  origin: KosOrigin;
  maxDistance: number;
}

export function parseExportBody(
  body: unknown,
): ValidationResult<ExportPayloadInput> {
  const record = asRecord(body);
  const items = (Array.isArray(record.items) ? record.items : []) as KosItem[];
  if (items.length === 0) {
    return { ok: false, error: HTTP_ERROR_MESSAGES.EMPTY_EXPORT };
  }

  const format: ExportFormat =
    record.format === EXPORT_FORMAT.JSON ? EXPORT_FORMAT.JSON : EXPORT_FORMAT.MD;
  const origin = (record.origin ?? {
    label: "Lokasi",
    lat: 0,
    lng: 0,
  }) as KosOrigin;
  const maxDistance = Number(record.maxDistance ?? 5000);

  return { ok: true, data: { items, format, origin, maxDistance } };
}

export function buildExportFile(input: ExportPayloadInput): {
  contentType: string;
  filename: string;
  content: string;
} {
  const slug =
    String(input.origin.label ?? "kos")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "kos";
  const stamp = new Date().toISOString().slice(0, 10);

  if (input.format === EXPORT_FORMAT.JSON) {
    return {
      contentType: "application/json; charset=utf-8",
      filename: `kos-${slug}-${stamp}.json`,
      content: JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          origin: input.origin,
          maxDistance: input.maxDistance,
          total: input.items.length,
          items: input.items,
        },
        null,
        2,
      ),
    };
  }

  return {
    contentType: "text/markdown; charset=utf-8",
    filename: `kos-${slug}-${stamp}.md`,
    content: renderMarkdown(input.items, {
      origin: input.origin,
      originLabel: input.origin.label,
      maxDistance: input.maxDistance,
    }),
  };
}
