/**
 * Client-side PDF generator using dynamically imported jsPDF + jspdf-autotable.
 * Works offline without the Express server and consumes only already-fetched data.
 */
import type { jsPDF } from "jspdf";
import type { CellHookData } from "jspdf-autotable";
import {
  PDF_LAYOUT,
  PDF_LINK_LABELS,
  buildPdfDocumentModel,
  type PdfDocumentModel,
  type PdfExportInput,
  type PdfLayout,
  type PdfLinkEntry,
} from "./export-pdf-data";
import { renderMobileKosPdf } from "./export-pdf-mobile";

export { PDF_LAYOUT, type PdfLayout };

type JsPdfWithAutoTable = jsPDF & { lastAutoTable?: { finalY?: number } };
type RgbColor = [number, number, number];

const COLORS = {
  DARK_SLATE: [71, 96, 114] as RgbColor,
  ACCENT_BLUE: [84, 140, 168] as RgbColor,
  CANVAS: [238, 238, 238] as RgbColor,
  ALT_ROW: [248, 250, 252] as RgbColor,
  MUTED: [95, 112, 126] as RgbColor,
  BORDER: [215, 222, 228] as RgbColor,
  WHATSAPP: [18, 122, 59] as RgbColor,
  WHITE: [255, 255, 255] as RgbColor,
};

const PAGE_MARGIN = 12;

function drawHeader(doc: jsPDF, model: PdfDocumentModel): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;

  doc.setFillColor(...COLORS.DARK_SLATE);
  doc.rect(0, 0, pageWidth, 24, "F");

  doc.setTextColor(...COLORS.WHITE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("KOS FINDER · LAPORAN HASIL PENCARIAN", PAGE_MARGIN, 8.5);

  doc.setFontSize(13);
  const titleLines = doc.splitTextToSize(model.title, contentWidth - 58);
  doc.text(titleLines[0] ?? model.title, PAGE_MARGIN, 16.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(model.countBadge, pageWidth - PAGE_MARGIN, 10, { align: "right" });
  doc.setFontSize(7.5);
  doc.text(`Dibuat: ${model.generatedLabel}`, pageWidth - PAGE_MARGIN, 16.5, {
    align: "right",
  });

  // Meta and active filter banner.
  const boxTop = 28;
  const boxHeight = model.filterSummary ? 22 : 16.5;
  doc.setFillColor(...COLORS.CANVAS);
  doc.setDrawColor(...COLORS.BORDER);
  doc.roundedRect(PAGE_MARGIN, boxTop, contentWidth, boxHeight, 2, 2, "FD");

  doc.setTextColor(...COLORS.DARK_SLATE);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(model.originLine, PAGE_MARGIN + 3, boxTop + 5.5, {
    maxWidth: contentWidth - 6,
  });

  if (model.filterSummary) {
    doc.setTextColor(...COLORS.ACCENT_BLUE);
    doc.setFont("helvetica", "bold");
    doc.text(`Filter aktif: ${model.filterSummary}`, PAGE_MARGIN + 3, boxTop + 10.8, {
      maxWidth: contentWidth - 6,
    });
  }

  // Inline stats strip inside the summary box.
  const statsY = boxTop + (model.filterSummary ? 17.5 : 12.2);
  const statStep = contentWidth / model.stats.length;
  model.stats.forEach((stat, index) => {
    const x = PAGE_MARGIN + 3 + index * statStep;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...COLORS.MUTED);
    doc.setFontSize(7.5);
    doc.text(`${stat.label}: `, x, statsY);
    const labelWidth = doc.getTextWidth(`${stat.label}: `);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...COLORS.DARK_SLATE);
    doc.text(stat.value, x + labelWidth, statsY);
  });

  return boxTop + boxHeight + 5;
}

function attachCellLinks(
  doc: jsPDF,
  data: CellHookData,
  links: readonly PdfLinkEntry[],
): void {
  if (links.length === 0) return;
  const fontSize = data.cell.styles.fontSize ?? 8;
  const lineHeight = (fontSize * doc.getLineHeightFactor()) / doc.internal.scaleFactor;
  const x = data.cell.x + data.cell.padding("left");
  const maxWidth = data.cell.width - data.cell.padding("left") - data.cell.padding("right");

  for (const link of links) {
    const lineIdx = data.cell.text.findIndex((line) => line.trim() === link.label);
    if (lineIdx < 0) continue;
    const lineY = data.cell.y + data.cell.padding("top") + lineIdx * lineHeight;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    const width = Math.min(doc.getTextWidth(link.label), maxWidth);
    const color =
      link.label === PDF_LINK_LABELS.WHATSAPP
        ? COLORS.WHATSAPP
        : COLORS.ACCENT_BLUE;
    doc.setDrawColor(...color);
    doc.setLineWidth(0.25);
    doc.line(x, lineY + lineHeight - 0.6, x + width, lineY + lineHeight - 0.6);
    doc.link(x, lineY, width, lineHeight, { url: link.url });
  }
}

function drawFooters(doc: jsPDF, originTitle: string): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.BORDER);
    doc.setLineWidth(0.2);
    doc.line(PAGE_MARGIN, pageHeight - 10, pageWidth - PAGE_MARGIN, pageHeight - 10);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.MUTED);
    doc.text(`Kos Finder · ${originTitle}`, PAGE_MARGIN, pageHeight - 5.5, {
      maxWidth: pageWidth - PAGE_MARGIN * 2 - 35,
    });
    doc.text(
      `Halaman ${page} / ${pageCount}`,
      pageWidth - PAGE_MARGIN,
      pageHeight - 5.5,
      { align: "right" },
    );
  }
}

/** Build a styled jsPDF document (desktop A4 landscape table or mobile portrait cards). */
export async function buildKosPdfDocument(
  input: PdfExportInput,
): Promise<{ doc: jsPDF; filename: string; model: PdfDocumentModel }> {
  const model = buildPdfDocumentModel(input);

  if (input.layout === PDF_LAYOUT.MOBILE) {
    const { jsPDF: JsPDF } = await import("jspdf");
    const doc = renderMobileKosPdf(JsPDF, model);
    return { doc, filename: model.filename, model };
  }

  const [{ jsPDF: JsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new JsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  }) as JsPdfWithAutoTable;

  const startY = drawHeader(doc, model);

  const tableBody = model.rows.map((row) => [
    row.index,
    row.nameInfo,
    row.distance,
    row.rating,
    row.contact,
    row.addressAndLink,
  ]);
  const rowByRaw = new WeakMap<object, (typeof model.rows)[number]>();
  tableBody.forEach((rawRow, index) => {
    const modelRow = model.rows[index];
    if (modelRow) rowByRaw.set(rawRow, modelRow);
  });

  autoTable(doc, {
    startY,
    rowPageBreak: "avoid",
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 15 },
    head: [["#", "Nama & Detail", "Jarak", "Rating", "Kontak", "Alamat & Maps"]],
    body: tableBody,
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 2.5,
      textColor: COLORS.DARK_SLATE,
      valign: "top",
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: COLORS.DARK_SLATE,
      textColor: COLORS.WHITE,
      fontStyle: "bold",
      fontSize: 8,
    },
    alternateRowStyles: { fillColor: COLORS.ALT_ROW },
    columnStyles: {
      0: { cellWidth: 10, halign: "right", fontStyle: "bold" },
      1: { cellWidth: 66 },
      2: { cellWidth: 20, halign: "right" },
      3: { cellWidth: 25 },
      4: { cellWidth: 54 },
      5: { cellWidth: 98 },
    },
    didDrawCell: (data) => {
      if (data.section !== "body") return;
      const row =
        (data.row.raw && typeof data.row.raw === "object"
          ? rowByRaw.get(data.row.raw)
          : undefined) ?? model.rows[data.row.index];
      if (!row) return;
      if (data.column.index === 4) {
        attachCellLinks(doc, data, row.contactLinks);
      } else if (data.column.index === 5 && row.mapsUrl) {
        attachCellLinks(doc, data, [
          { label: PDF_LINK_LABELS.MAPS, url: row.mapsUrl },
        ]);
      }
    },
  });

  // Append already-fetched reviews if any item had reviews loaded.
  if (model.reviews.length > 0) {
    const afterTableY = (doc.lastAutoTable?.finalY ?? startY) + 8;
    const pageHeight = doc.internal.pageSize.getHeight();
    const sectionY =
      afterTableY > pageHeight - 35 ? (doc.addPage(), PAGE_MARGIN + 4) : afterTableY;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.DARK_SLATE);
    doc.text("Ulasan yang Sudah Dimuat", PAGE_MARGIN, sectionY);

    autoTable(doc, {
      startY: sectionY + 3,
      rowPageBreak: "avoid",
      margin: { left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 15 },
      head: [["Nama Kos", "Pengulas", "Rating", "Komentar"]],
      body: model.reviews.map((r) => [r.kosName, r.author, r.rating, r.text]),
      styles: {
        font: "helvetica",
        fontSize: 7.5,
        cellPadding: 2.2,
        textColor: COLORS.DARK_SLATE,
        valign: "top",
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: COLORS.ACCENT_BLUE,
        textColor: COLORS.WHITE,
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: COLORS.ALT_ROW },
      columnStyles: {
        0: { cellWidth: 52, fontStyle: "bold" },
        1: { cellWidth: 38 },
        2: { cellWidth: 20 },
        3: { cellWidth: 163 },
      },
    });
  }

  drawFooters(doc, model.title);
  return { doc, filename: model.filename, model };
}

/** Generate and trigger an immediate browser PDF download. */
export async function downloadKosPdf(input: PdfExportInput): Promise<void> {
  const { doc, filename } = await buildKosPdfDocument(input);
  doc.save(filename);
}
