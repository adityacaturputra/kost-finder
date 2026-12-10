/**
 * Mobile-optimized portrait PDF renderer (120 x 213 mm, single-column cards).
 * Designed for comfortable vertical phone reading with zero horizontal scrolling
 * or pinch-zooming, plus large finger-friendly clickable WhatsApp & Maps pills.
 */
import type { jsPDF } from "jspdf";
import type {
  PdfDocumentModel,
  PdfReviewRow,
  PdfTableRow,
} from "./export-pdf-data";

type RgbColor = [number, number, number];

const MOBILE_PAGE = {
  WIDTH: 120,
  HEIGHT: 213,
  MARGIN: 6,
  FOOTER_SPACE: 11,
  CARD_GAP: 3.5,
} as const;

const COLORS = {
  DARK_SLATE: [71, 96, 114] as RgbColor,
  ACCENT_BLUE: [84, 140, 168] as RgbColor,
  CANVAS: [238, 238, 238] as RgbColor,
  MUTED: [95, 112, 126] as RgbColor,
  BORDER: [215, 222, 228] as RgbColor,
  WHATSAPP: [18, 122, 59] as RgbColor,
  SUBTLE_WHITE: [220, 230, 238] as RgbColor,
  WHITE: [255, 255, 255] as RgbColor,
};

interface ActionPill {
  label: string;
  url: string;
  fill: RgbColor;
  text: RgbColor;
  border?: RgbColor;
}

const CONTENT_WIDTH = MOBILE_PAGE.WIDTH - MOBILE_PAGE.MARGIN * 2;
const MAX_Y = MOBILE_PAGE.HEIGHT - MOBILE_PAGE.FOOTER_SPACE;

function drawMobileHeader(doc: jsPDF, model: PdfDocumentModel): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  const titleLines = doc.splitTextToSize(model.title, CONTENT_WIDTH).slice(0, 2);
  const bannerHeight = 15 + titleLines.length * 4.8;

  doc.setFillColor(...COLORS.DARK_SLATE);
  doc.rect(0, 0, MOBILE_PAGE.WIDTH, bannerHeight, "F");

  doc.setTextColor(...COLORS.SUBTLE_WHITE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text("KOS FINDER · VERSI MOBILE", MOBILE_PAGE.MARGIN, 6.2);

  doc.setTextColor(...COLORS.WHITE);
  doc.setFontSize(11.5);
  doc.text(titleLines, MOBILE_PAGE.MARGIN, 11.5);

  doc.setTextColor(...COLORS.SUBTLE_WHITE);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(
    `${model.countBadge} · ${model.generatedLabel}`,
    MOBILE_PAGE.MARGIN,
    bannerHeight - 3,
  );

  // Summary card directly beneath the banner.
  const boxTop = bannerHeight + 3.5;
  const innerW = CONTENT_WIDTH - 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const originLines = doc.splitTextToSize(model.originLine, innerW);
  const filterLines = model.filterSummary
    ? doc.splitTextToSize(`Filter: ${model.filterSummary}`, innerW)
    : [];

  const statsRows = Math.ceil(model.stats.length / 2);
  const boxHeight =
    4 +
    originLines.length * 3.6 +
    (filterLines.length > 0 ? filterLines.length * 3.6 + 1.5 : 0) +
    statsRows * 4.8 +
    3;

  doc.setFillColor(...COLORS.CANVAS);
  doc.setDrawColor(...COLORS.BORDER);
  doc.setLineWidth(0.2);
  doc.roundedRect(MOBILE_PAGE.MARGIN, boxTop, CONTENT_WIDTH, boxHeight, 2, 2, "FD");

  let y = boxTop + 5;
  doc.setTextColor(...COLORS.DARK_SLATE);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(originLines, MOBILE_PAGE.MARGIN + 3, y);
  y += originLines.length * 3.6;

  if (filterLines.length > 0) {
    y += 1.5;
    doc.setTextColor(...COLORS.ACCENT_BLUE);
    doc.setFont("helvetica", "bold");
    doc.text(filterLines, MOBILE_PAGE.MARGIN + 3, y);
    y += filterLines.length * 3.6;
  }

  y += 2;
  const colW = innerW / 2;
  model.stats.forEach((stat, index) => {
    const col = index % 2;
    const rowIdx = Math.floor(index / 2);
    const sx = MOBILE_PAGE.MARGIN + 3 + col * colW;
    const sy = y + rowIdx * 4.8;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...COLORS.MUTED);
    doc.setFontSize(7.5);
    doc.text(`${stat.label}: `, sx, sy);
    const lw = doc.getTextWidth(`${stat.label}: `);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...COLORS.DARK_SLATE);
    doc.text(stat.value, sx + lw, sy);
  });

  return boxTop + boxHeight + 4;
}

function buildActionPills(row: PdfTableRow): ActionPill[] {
  const pills: ActionPill[] = [];
  if (row.mapsUrl) {
    pills.push({
      label: "Buka Maps",
      url: row.mapsUrl,
      fill: COLORS.ACCENT_BLUE,
      text: COLORS.WHITE,
    });
  }
  if (row.whatsappUrl) {
    pills.push({
      label: "WhatsApp",
      url: row.whatsappUrl,
      fill: COLORS.WHATSAPP,
      text: COLORS.WHITE,
    });
  }
  if (row.website) {
    const shortLabel =
      row.website.label.length > 22
        ? `${row.website.label.slice(0, 20)}...`
        : row.website.label;
    pills.push({
      label: shortLabel,
      url: row.website.url,
      fill: COLORS.WHITE,
      text: COLORS.DARK_SLATE,
      border: COLORS.BORDER,
    });
  }
  return pills;
}

function drawKosCard(doc: jsPDF, row: PdfTableRow, cursorY: number): number {
  const cardX = MOBILE_PAGE.MARGIN;
  const innerX = cardX + 4.8;
  const innerW = CONTENT_WIDTH - 8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  const distWidth = Math.max(doc.getTextWidth(row.distance) + 5, 16);

  doc.setFontSize(10);
  const titleLines = doc.splitTextToSize(
    `#${row.index}  ${row.name}`,
    innerW - distWidth - 3,
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.3);
  const summaryParts = [
    row.ratingInline ? `Rating ${row.ratingInline}` : null,
    row.metaLine,
  ].filter(Boolean);
  const summaryLines =
    summaryParts.length > 0
      ? doc.splitTextToSize(summaryParts.join(" · "), innerW)
      : [];

  const detailLines: string[] = [];
  const pushDetail = (text: string) => {
    detailLines.push(...doc.splitTextToSize(text, innerW));
  };
  if (row.phone) pushDetail(`Telp: ${row.phone}`);
  if (row.hours) pushDetail(`Jam: ${row.hours}`);
  if (row.address) pushDetail(row.address);
  if (row.plusCode) pushDetail(`Plus Code: ${row.plusCode}`);

  const pills = buildActionPills(row);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  const pillLayouts: { pill: ActionPill; x: number; rowIdx: number; w: number }[] = [];
  let px = 0;
  let pillRow = 0;
  for (const pill of pills) {
    const w = Math.min(doc.getTextWidth(pill.label) + 7, innerW);
    if (px > 0 && px + w > innerW) {
      px = 0;
      pillRow += 1;
    }
    pillLayouts.push({ pill, x: px, rowIdx: pillRow, w });
    px += w + 2.5;
  }
  const pillBlockHeight = pills.length > 0 ? (pillRow + 1) * 7.4 + (pillRow > 0 ? 1.5 : 0) + 2 : 0;

  const cardHeight =
    4.5 +
    titleLines.length * 4.4 +
    (summaryLines.length > 0 ? summaryLines.length * 3.8 + 1 : 0) +
    (detailLines.length > 0 ? detailLines.length * 3.7 + 1.5 : 0) +
    pillBlockHeight +
    2.5;

  let topY = cursorY;
  if (topY + cardHeight > MAX_Y) {
    doc.addPage();
    topY = MOBILE_PAGE.MARGIN;
  }

  // Card container and left brand accent bar.
  doc.setFillColor(...COLORS.WHITE);
  doc.setDrawColor(...COLORS.BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(cardX, topY, CONTENT_WIDTH, cardHeight, 2.2, 2.2, "FD");

  doc.setFillColor(...COLORS.ACCENT_BLUE);
  doc.roundedRect(cardX, topY, 1.8, cardHeight, 1, 1, "F");

  // Distance pill (top-right).
  const distX = cardX + CONTENT_WIDTH - 3.2 - distWidth;
  doc.setFillColor(...COLORS.CANVAS);
  doc.roundedRect(distX, topY + 2.8, distWidth, 5.4, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.ACCENT_BLUE);
  doc.text(row.distance, distX + distWidth / 2, topY + 6.5, { align: "center" });

  // Title.
  let y = topY + 6.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.DARK_SLATE);
  doc.text(titleLines, innerX, y);
  y += titleLines.length * 4.4;

  // Rating & category summary.
  if (summaryLines.length > 0) {
    y += 0.6;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.3);
    doc.setTextColor(...COLORS.DARK_SLATE);
    doc.text(summaryLines, innerX, y);
    y += summaryLines.length * 3.8;
  }

  // Fetched details.
  if (detailLines.length > 0) {
    y += 1.2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.3);
    doc.setTextColor(...COLORS.MUTED);
    doc.text(detailLines, innerX, y);
    y += detailLines.length * 3.7;
  }

  // Clickable action pills.
  if (pillLayouts.length > 0) {
    const basePillY = y + 0.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    for (const item of pillLayouts) {
      const bx = innerX + item.x;
      const by = basePillY + item.rowIdx * 8.4;
      const bh = 6.8;
      doc.setFillColor(...item.pill.fill);
      if (item.pill.border) {
        doc.setDrawColor(...item.pill.border);
        doc.setLineWidth(0.25);
        doc.roundedRect(bx, by, item.w, bh, 1.6, 1.6, "FD");
      } else {
        doc.roundedRect(bx, by, item.w, bh, 1.6, 1.6, "F");
      }
      doc.setTextColor(...item.pill.text);
      doc.text(item.pill.label, bx + item.w / 2, by + 4.5, { align: "center" });
      doc.link(bx, by, item.w, bh, { url: item.pill.url });
    }
  }

  return topY + cardHeight + MOBILE_PAGE.CARD_GAP;
}

function drawMobileReviews(
  doc: jsPDF,
  reviews: readonly PdfReviewRow[],
  startY: number,
): void {
  if (reviews.length === 0) return;

  let y = startY + 2;
  if (y + 24 > MAX_Y) {
    doc.addPage();
    y = MOBILE_PAGE.MARGIN + 3;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.DARK_SLATE);
  doc.text("Ulasan yang Sudah Dimuat", MOBILE_PAGE.MARGIN, y);
  y += 4.5;

  const innerW = CONTENT_WIDTH - 6;
  for (const review of reviews) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    const headLines = doc.splitTextToSize(
      `${review.kosName} · ${review.rating}`,
      innerW,
    );
    const authorLine = review.author.replace(/\n/g, " · ");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    const bodyLines = doc.splitTextToSize(review.text, innerW);

    const cardH = 4 + headLines.length * 3.8 + 3.8 + bodyLines.length * 3.6 + 2.5;
    if (y + cardH > MAX_Y) {
      doc.addPage();
      y = MOBILE_PAGE.MARGIN;
    }

    doc.setFillColor(...COLORS.WHITE);
    doc.setDrawColor(...COLORS.BORDER);
    doc.setLineWidth(0.2);
    doc.roundedRect(MOBILE_PAGE.MARGIN, y, CONTENT_WIDTH, cardH, 2, 2, "FD");

    let cy = y + 4.8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.DARK_SLATE);
    doc.text(headLines, MOBILE_PAGE.MARGIN + 3, cy);
    cy += headLines.length * 3.8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.ACCENT_BLUE);
    doc.text(authorLine, MOBILE_PAGE.MARGIN + 3, cy, { maxWidth: innerW });
    cy += 3.8;

    doc.setFontSize(8);
    doc.setTextColor(...COLORS.MUTED);
    doc.text(bodyLines, MOBILE_PAGE.MARGIN + 3, cy);

    y += cardH + 2.8;
  }
}

function drawMobileFooters(doc: jsPDF): void {
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.BORDER);
    doc.setLineWidth(0.2);
    doc.line(
      MOBILE_PAGE.MARGIN,
      MOBILE_PAGE.HEIGHT - 8.5,
      MOBILE_PAGE.WIDTH - MOBILE_PAGE.MARGIN,
      MOBILE_PAGE.HEIGHT - 8.5,
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.MUTED);
    doc.text("Kos Finder · Versi Mobile", MOBILE_PAGE.MARGIN, MOBILE_PAGE.HEIGHT - 4.5);
    doc.text(
      `Hal. ${page} / ${totalPages}`,
      MOBILE_PAGE.WIDTH - MOBILE_PAGE.MARGIN,
      MOBILE_PAGE.HEIGHT - 4.5,
      { align: "right" },
    );
  }
}

/** Render a mobile-friendly single-column card PDF document. */
export function renderMobileKosPdf(
  JsPDF: new (options: Record<string, unknown>) => jsPDF,
  model: PdfDocumentModel,
): jsPDF {
  const doc = new JsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [MOBILE_PAGE.WIDTH, MOBILE_PAGE.HEIGHT],
  });

  let cursorY = drawMobileHeader(doc, model);
  for (const row of model.rows) {
    cursorY = drawKosCard(doc, row, cursorY);
  }
  drawMobileReviews(doc, model.reviews, cursorY);
  drawMobileFooters(doc);
  return doc;
}
