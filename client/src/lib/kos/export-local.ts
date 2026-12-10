/**
 * Client-side Markdown & JSON exporter so downloads work even when the
 * Chromium Express server is sleeping or unavailable (Google Maps API mode).
 */
import {
  EXPORT_FORMAT,
  type ExportFormat,
  type KosItem,
  type KosOrigin,
} from "@kost-finder/shared";
import { formatDistance } from "./format";

/** Convert an arbitrary place label into a safe, concise filename slug. */
export function buildExportSlug(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "kos"
  );
}

function escapePipe(value: string | null | undefined): string {
  return String(value ?? "-").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function renderLocalMarkdown(
  items: readonly KosItem[],
  origin: KosOrigin,
  maxDistance: number,
): string {
  const lines: string[] = [
    `# Daftar Kosan Dekat ${origin.label}`,
    "",
    `- **Titik acuan:** ${origin.label} (\`${origin.lat.toFixed(5)}, ${origin.lng.toFixed(5)}\`)`,
    `- **Radius maksimum:** ${formatDistance(maxDistance)}`,
    `- **Total ditemukan:** ${items.length} kosan`,
    "",
    "| # | Nama Kos | Jarak | Rating | Telepon / WA | Alamat | Maps |",
    "| ---: | :--- | ---: | :--- | :--- | :--- | :--- |",
  ];

  items.forEach((item, index) => {
    const rating = item.rating
      ? `${item.rating.toFixed(1)}${item.reviewCount ? ` (${item.reviewCount})` : ""}`
      : "-";
    const contactParts = [
      item.phone,
      item.whatsappLink ? `[WA](${item.whatsappLink})` : null,
    ].filter(Boolean);
    const contact = contactParts.length > 0 ? contactParts.join(" · ") : "-";

    lines.push(
      `| ${index + 1} | ${escapePipe(item.name)} | ${formatDistance(item.distance)} | ${rating} | ${contact} | ${escapePipe(item.address)} | [Buka](${item.url}) |`,
    );
  });

  return `${lines.join("\n")}\n`;
}

export interface LocalExportFile {
  contentType: string;
  filename: string;
  content: string;
}

/** Build export file content and metadata (pure, unit-testable without DOM). */
export function buildLocalExportFile(input: {
  items: readonly KosItem[];
  origin: KosOrigin;
  maxDistance: number;
  format: ExportFormat;
}): LocalExportFile {
  const slug = buildExportSlug(input.origin.label || "kos");
  const stamp = new Date().toISOString().slice(0, 10);
  const isJson = input.format === EXPORT_FORMAT.JSON;

  return {
    contentType: isJson
      ? "application/json; charset=utf-8"
      : "text/markdown; charset=utf-8",
    filename: `kos-${slug}-${stamp}.${isJson ? "json" : "md"}`,
    content: isJson
      ? JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            origin: input.origin,
            maxDistance: input.maxDistance,
            total: input.items.length,
            items: input.items,
          },
          null,
          2,
        )
      : renderLocalMarkdown(input.items, input.origin, input.maxDistance),
  };
}

/** Trigger an immediate browser file download without requiring the Express backend. */
export function downloadLocalKosExport(input: {
  items: readonly KosItem[];
  origin: KosOrigin;
  maxDistance: number;
  format: ExportFormat;
}): void {
  const file = buildLocalExportFile(input);
  const blob = new Blob([file.content], { type: file.contentType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = file.filename;
  link.click();
  URL.revokeObjectURL(objectUrl);
}
