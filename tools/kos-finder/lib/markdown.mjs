/**
 * Render daftar kosan menjadi laporan Markdown.
 * Dipakai CLI (dan bisa dipakai webapp untuk export).
 */
import { formatDistance } from "./geo.mjs";
import { areaFromAddress, formatAddress } from "./extract.mjs";
import { whatsappLink } from "./pipeline.mjs";

function contactCell(item) {
  const wa = whatsappLink(item);
  const waMd = wa ? `[WA](<${wa}>)` : null;
  if (item.phone) {
    return `[\`${item.phone}\`](tel:${item.phone})${waMd ? ` · ${waMd}` : ""}`;
  }
  return waMd || "-";
}

function ratingCell(item) {
  const rating = item.rating ? String(item.rating).replace(".", ",") : null;
  if (!rating) return "-";
  const count = item.reviewCount ? ` (${item.reviewCount})` : "";
  return `${rating}${count}`;
}

/**
 * @param {Array<object>} rows daftar kosan (sudah terurut)
 * @param {{origin: {lat:number,lng:number}, originLabel?: string, maxDistance: number}} meta
 */
export function renderMarkdown(rows, meta) {
  const stamp = new Date().toLocaleString("id-ID", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });

  const within1 = rows.filter((r) => r.distance <= 1000).length;
  const within3 = rows.filter((r) => r.distance <= 3000).length;
  const withPhone = rows.filter((r) => r.phone).length;
  const withWa = rows.filter((r) => whatsappLink(r)).length;
  const realWa = rows.filter((r) => r.whatsapp).length;
  const rated = rows.filter((r) => r.rating);
  const avgRating = rated.length
    ? (rated.reduce((sum, r) => sum + r.rating, 0) / rated.length).toFixed(1)
    : null;

  const lines = [];
  lines.push("# Daftar Kosan di Sekitar Titik Pencarian");
  lines.push("");
  lines.push(
    `> Titik acuan: **${meta.originLabel ?? "custom"}** — \`${meta.origin.lat}, ${meta.origin.lng}\``,
  );
  lines.push(`> Sumber data: **Google Maps** · Diambil: ${stamp} WIB`);
  lines.push(
    `> Radius: **${formatDistance(meta.maxDistance)}** dari titik acuan`,
  );
  lines.push("");
  lines.push("## Ringkasan");
  lines.push("");
  lines.push(`- Total kosan: **${rows.length}**`);
  lines.push(`- Jarak ≤ 1 km: **${within1}**`);
  lines.push(`- Jarak ≤ 3 km: **${within3}**`);
  lines.push(`- Punya nomor telepon: **${withPhone}**`);
  lines.push(`- Bisa dihubungi via WhatsApp: **${withWa}**`);
  if (realWa > 0) {
    lines.push(`- Link WhatsApp asli dari Google Maps: **${realWa}**`);
  }
  if (avgRating) lines.push(`- Rata-rata rating: **${avgRating}** / 5`);
  lines.push("");

  const areas = new Map();
  for (const row of rows) {
    const area = areaFromAddress(row.address);
    if (!area) continue;
    areas.set(area, (areas.get(area) ?? 0) + 1);
  }
  if (areas.size > 0) {
    lines.push("### Sebaran per Kecamatan");
    lines.push("");
    lines.push("| Kecamatan | Jumlah Kos |");
    lines.push("| --------- | ---------- |");
    [...areas.entries()]
      .sort((a, b) => b[1] - a[1])
      .forEach(([area, count]) => lines.push(`| ${area} | ${count} |`));
    lines.push("");
  }

  lines.push("## Daftar Kosan");
  lines.push("");
  if (rows.length === 0) {
    lines.push("_Tidak ada kosan yang cocok dengan filter._");
  } else {
    lines.push("| No | Nama Kos | Jarak | Kontak | Rating | Alamat | Link Google Maps |");
    lines.push("| -- | -------- | ----- | ------ | ------ | ------ | ---------------- |");
    rows.forEach((row, index) => {
      const address = (formatAddress(row.address) ?? "-").replace(/\|/g, "\\|");
      lines.push(
        `| ${index + 1} | **${String(row.name).replace(/\|/g, "\\|")}** | ${formatDistance(
          row.distance,
        )} | ${contactCell(row)} | ${ratingCell(row)} | ${address} | [Buka Maps](${row.url}) |`,
      );
    });
  }

  lines.push("");
  lines.push("> Nomor kontak & link WhatsApp diambil dari listing publik Google Maps.");
  lines.push("");
  return `${lines.join("\n")}\n`;
}
