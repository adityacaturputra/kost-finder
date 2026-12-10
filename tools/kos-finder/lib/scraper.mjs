/**
 * Layer browser (Puppeteer) untuk mengambil data dari Google Maps.
 * Dipakai oleh CLI maupun API route webapp.
 */
import fs from "node:fs/promises";
import puppeteer from "puppeteer-core";
import { UA, sleep } from "./constants.mjs";
import {
  normalizePhone,
  normalizeWhatsAppUrl,
  cleanName,
  addressFromCard,
  categoryFromCard,
  phoneFromText,
  parseRating,
  parseReviewCount,
  cleanPlaceUrl,
  coordsFromUrl,
} from "./extract.mjs";
import { nominatimGeocode } from "./geocode.mjs";

/** Cari binary Chrome/Chromium yang terpasang di mesin. */
export async function resolveChromePath(explicitPath) {
  const candidates = [
    explicitPath,
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      /* lanjut */
    }
  }
  throw new Error(
    "Chrome/Chromium tidak ditemukan. Set env CHROME_PATH atau pakai opsi --chrome <path>.",
  );
}

function isLowMemoryMode() {
  return (
    process.env.CHROME_LOW_MEMORY === "1" ||
    process.env.CHROME_LOW_MEMORY === "true"
  );
}

function resolveMaxScrolls() {
  const configured = Number(process.env.CHROME_MAX_SCROLLS);
  if (Number.isFinite(configured) && configured >= 3 && configured <= 60) {
    return Math.floor(configured);
  }
  return isLowMemoryMode() ? 16 : 45;
}

const BLOCKED_RESOURCE_TYPES = new Set(["image", "media", "font", "manifest"]);
const BLOCKED_URL_RE =
  /(\/maps\/vt\?|khms\d*\.google|lh\d\.googleusercontent\.com|streetviewpixels-pa\.googleapis\.com|ggpht\.com|gstatic\.com\/images|maps\.gstatic\.com\/mapfiles|doubleclick\.net|google-analytics\.com)/i;

/** Buka browser headless. */
export async function openBrowser({ chromePath, headless = true } = {}) {
  const executablePath = await resolveChromePath(chromePath);
  const noSandbox =
    process.env.CHROME_NO_SANDBOX === "1" ||
    process.env.CHROME_NO_SANDBOX === "true";
  const lowMemory = isLowMemoryMode();

  const args = [
    "--lang=id-ID",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-blink-features=AutomationControlled",
    lowMemory ? "--window-size=1024,768" : "--window-size=1440,900",
  ];

  if (noSandbox) {
    args.push(
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    );
  }

  if (lowMemory) {
    args.push(
      "--disable-webgl",
      "--disable-webgl2",
      "--disable-3d-apis",
      "--disable-software-rasterizer",
      "--disable-accelerated-2d-canvas",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-sync",
      "--disable-features=Translate,BackForwardCache,AcceptCHFrame,MediaRouter,OptimizationHints",
      "--metrics-recording-only",
      "--mute-audio",
      "--disk-cache-size=1",
      "--media-cache-size=1",
      "--no-zygote",
      "--renderer-process-limit=1",
      "--js-flags=--max-old-space-size=160",
    );
  }

  return puppeteer.launch({
    executablePath,
    headless,
    args,
  });
}

/** Buat tab baru dengan konfigurasi standar. */
export async function createPage(browser) {
  const lowMemory = isLowMemoryMode();
  const page = await browser.newPage();
  await page.setViewport(
    lowMemory ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
  );
  await page.setUserAgent(UA);
  await page.setExtraHTTPHeaders({
    "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
  });

  if (lowMemory) {
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (
        BLOCKED_RESOURCE_TYPES.has(req.resourceType()) ||
        BLOCKED_URL_RE.test(req.url())
      ) {
        req.abort().catch(() => {});
        return;
      }
      req.continue().catch(() => {});
    });
  }

  return page;
}

/** Tutup dialog consent/cookie kalau muncul. */
export async function dismissConsent(page) {
  if (!page.url().includes("consent")) {
    const hasDialog = await page
      .$('button[aria-label*="Terima"], button[aria-label*="Accept"]')
      .catch(() => null);
    if (!hasDialog) return;
  }
  for (const label of ["Terima semua", "Accept all", "Setuju", "I agree"]) {
    const clicked = await page
      .evaluate((text) => {
        const button = [...document.querySelectorAll("button")].find((el) =>
          (el.textContent || "").toLowerCase().includes(text.toLowerCase()),
        );
        if (!button) return false;
        button.click();
        return true;
      }, label)
      .catch(() => false);
    if (clicked) {
      await sleep(1000);
      return;
    }
  }
}

/** Deteksi halaman blokir/captcha Google Maps. */
export async function isBlocked(page) {
  return page
    .evaluate(() => {
      const text = (document.body.innerText || "").toLowerCase();
      return (
        text.includes("unusual traffic") ||
        text.includes("sistem kami mendeteksi") ||
        text.includes("recaptcha") ||
        text.includes("verifikasi bahwa anda bukan robot")
      );
    })
    .catch(() => false);
}

function mapRawCards(cards) {
  return cards.map((card) => {
    const name = cleanName(card.name);
    const rating = parseRating(
      card.cardText.split("\n").find((l) => /^\d[,.]\d/.test(l.trim())),
    );
    return {
      name,
      url: cleanPlaceUrl(card.url),
      cardText: card.cardText,
      rating,
      reviewCount: parseReviewCount(card.cardText),
      phone: phoneFromText(card.cardText),
      address: addressFromCard(card.cardText),
      category: categoryFromCard(card.cardText, name),
    };
  });
}

async function readFeedCards(page) {
  const cards = await page.$$eval(
    'div[role="feed"] a[href*="/maps/place/"]',
    (anchors) =>
      anchors.map((anchor) => {
        const card =
          anchor.closest('div[role="feed"] > div') ??
          anchor.closest("div") ??
          anchor.parentElement;
        return {
          name: (anchor.getAttribute("aria-label") || "").trim(),
          url: anchor.href,
          cardText: card ? card.innerText.trim() : "",
        };
      }),
  );
  return mapRawCards(cards);
}

/** Scroll panel hasil sampai habis, lalu ambil semua kartu tempat. */
export async function collectFromQuery(
  page,
  query,
  origin,
  zoom = 15,
  { onCards, signal } = {},
) {
  if (signal?.aborted) return [];

  const url =
    "https://www.google.com/maps/search/" +
    encodeURIComponent(query) +
    `/@${origin.lat},${origin.lng},${zoom}z?hl=id&gl=id`;

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  if (signal?.aborted) return [];
  await dismissConsent(page);
  if (signal?.aborted) return [];

  const hasFeed = await page
    .waitForSelector('div[role="feed"]', { timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  if (!hasFeed || signal?.aborted) return [];

  let previous = 0;
  let stable = 0;
  const maxScrolls = resolveMaxScrolls();
  for (let i = 0; i < maxScrolls; i += 1) {
    if (signal?.aborted) break;

    await page.evaluate(() => {
      const feed = document.querySelector('div[role="feed"]');
      if (feed) feed.scrollTo(0, feed.scrollHeight);
      window.scrollBy(0, 2000);
    });
    await sleep(1100);
    if (signal?.aborted) break;

    const count = await page.$$eval(
      'div[role="feed"] a[href*="/maps/place/"]',
      (els) => els.length,
    );
    if (count === previous) {
      stable += 1;
      if (stable >= 3) break;
    } else {
      stable = 0;
      previous = count;
      if (typeof onCards === "function") {
        const batch = await readFeedCards(page).catch(() => []);
        if (batch.length > 0) {
          onCards(batch);
        }
      }
    }

    const ended = await page.evaluate(() => {
      const text = document.body.innerText.toLowerCase();
      return (
        text.includes("anda telah mencapai akhir daftar") ||
        text.includes("you've reached the end of the list")
      );
    });
    if (ended) break;
  }

  if (signal?.aborted) return [];
  return readFeedCards(page);
}


/**
 * Buka halaman detail tempat: telepon, alamat, website, WhatsApp, rating,
 * jumlah ulasan, kategori, harga, jam buka, plus code.
 */
export async function readPlaceDetails(page, url) {
  const details = {
    phone: null,
    address: null,
    website: null,
    whatsapp: null,
    rating: null,
    reviewCount: null,
    category: null,
    priceRange: null,
    plusCode: null,
    hours: null,
    photoCount: null,
    name: null,
    waChecked: false,
  };

  try {
    await page.goto(cleanPlaceUrl(url), {
      waitUntil: "domcontentloaded",
      timeout: 25000,
    });
    await dismissConsent(page);

    const ready = await page
      .waitForSelector('[data-item-id="address"], h1', { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    if (!ready) return details;

    await sleep(700);

    const raw = await page.evaluate(() => {
      const pick = (el) =>
        el ? (el.getAttribute("aria-label") || el.textContent || "").trim() : null;

      const phoneEl = document.querySelector('[data-item-id^="phone:tel:"]');
      const addrEl = document.querySelector('[data-item-id="address"]');
      const siteEl = document.querySelector('[data-item-id^="authority"]');
      const plusEl = document.querySelector('[data-item-id="oloc"]');
      const hoursEl = document.querySelector('[data-item-id="oh"]');
      const ratingEl = document.querySelector('div.F7nice span[aria-hidden="true"]');
      const countEl = document.querySelector(
        'div.F7nice span[aria-label*="ulasan" i], div.F7nice span[aria-label*="review" i]',
      );
      const countText = document.querySelector("div.F7nice");
      const categoryEl = document.querySelector(
        'button[jsaction*="category"], button.DkEaL',
      );
      const priceEl = document.querySelector("span.mgr77e");
      const photoEl = [...document.querySelectorAll("button")].find((el) =>
        /foto|photo/i.test(el.getAttribute("aria-label") || ""),
      );

      let address = pick(addrEl);
      if (!address) {
        address =
          (document.body.innerText || "")
            .split("\n")
            .map((line) => line.trim())
            .find(
              (line) =>
                /^(jl\.?|jln\.?|jalan|gg\.?|gang|kp\.?)\s/i.test(line) &&
                line.length > 20,
            ) ?? null;
      }

      return {
        name: (document.querySelector("h1")?.textContent || "").trim() || null,
        phone: phoneEl
          ? (phoneEl.getAttribute("data-item-id") || "").replace(/^phone:tel:/, "")
          : null,
        address,
        website: siteEl
          ? (siteEl.getAttribute("href") || siteEl.getAttribute("aria-label") || "")
              .replace(/^(Situs Web|Website)\s*:\s*/i, "")
              .trim() || null
          : null,
        plusCode: pick(plusEl),
        hours: hoursEl ? pick(hoursEl) : null,
        rating: ratingEl ? ratingEl.textContent.trim() : null,
        reviewCount: countEl
          ? pick(countEl)
          : countText
            ? countText.textContent
            : null,
        category: categoryEl ? pick(categoryEl) : null,
        priceRange: priceEl ? priceEl.textContent.trim() : null,
        photoCount: photoEl ? pick(photoEl) : null,
      };
    });

    const waFromWebsite = normalizeWhatsAppUrl(raw.website);

    details.name = raw.name;
    details.phone = normalizePhone(raw.phone);
    details.address = raw.address
      ? raw.address
          .replace(/^address:\s*/i, "")
          .replace(/^(Alamat|Address)\s*:\s*/i, "")
      : null;
    details.whatsapp = waFromWebsite;
    details.website = waFromWebsite ? null : raw.website;
    details.rating = parseRating(raw.rating);
    details.reviewCount = parseReviewCount(raw.reviewCount);
    details.category = raw.category;
    details.priceRange = raw.priceRange;
    details.plusCode = raw.plusCode
      ? raw.plusCode.replace(/^Plus Codes:\s*/i, "")
      : null;
    details.hours = raw.hours;
    details.photoCount = (() => {
      const match = String(raw.photoCount ?? "").match(/(\d[\d.]*)\s*(foto|photo)/i);
      return match ? match[1] : null;
    })();
    details.waChecked = true;
  } catch {
    /* biarkan kosong kalau halaman gagal dibuka */
  }

  return details;
}

/** Cari koordinat sebuah tempat dari nama/alamat (untuk input origin di UI). */
export async function geocodePlace(page, query) {
  const url =
    "https://www.google.com/maps/search/" +
    encodeURIComponent(query) +
    "?hl=id&gl=id";
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await dismissConsent(page);

  const ok = await page
    .waitForSelector('div[role="feed"] a[href*="/maps/place/"]', { timeout: 15000 })
    .then(() => true)
    .catch(() => false);

  if (ok) {
    await sleep(700);

    const first = await page.evaluate(() => {
      const anchor = document.querySelector(
        'div[role="feed"] a[href*="/maps/place/"]',
      );
      if (!anchor) return null;
      const card = anchor.closest('div[role="feed"] > div') ?? anchor.parentElement;
      return {
        name: (anchor.getAttribute("aria-label") || "").trim(),
        url: anchor.href,
        cardText: card ? card.innerText.trim() : "",
      };
    });

    if (first) {
      const coords = coordsFromUrl(first.url);
      if (coords) {
        return {
          label: first.name,
          lat: coords.lat,
          lng: coords.lng,
          url: first.url,
          address: addressFromCard(first.cardText),
        };
      }
    }
  }

  // Fallback 1: Google Maps langsung membuka satu tempat (URL memuat koordinat).
  const urlCoords = coordsFromUrl(page.url());
  if (urlCoords) {
    const label = await page
      .evaluate(() => document.querySelector("h1")?.textContent?.trim() || null)
      .catch(() => null);
    return {
      label: label || query,
      lat: urlCoords.lat,
      lng: urlCoords.lng,
      url: page.url(),
      address: null,
    };
  }

  // Fallback 2: nama wilayah/kecamatan → Nominatim (OpenStreetMap).
  return nominatimGeocode(query);
}

/**
 * Ambil ulasan (review) sebuah tempat. Dipakai untuk panel detail di webapp.
 * @returns {{rating: number|null, reviewCount: number|null, reviews: Array<object>}}
 */
export async function readPlaceReviews(page, url, limit = 8) {
  const result = { rating: null, reviewCount: null, reviews: [] };

  try {
    await page.goto(cleanPlaceUrl(url), {
      waitUntil: "domcontentloaded",
      timeout: 25000,
    });
    await dismissConsent(page);
    await page.waitForSelector("h1", { timeout: 10000 }).catch(() => {});
    await sleep(600);

    // Ambil rating & jumlah ulasan SEBELUM pindah tab (elemennya hilang setelahnya).
    const header = await page
      .evaluate(() => {
        const ratingEl = document.querySelector('div.F7nice span[aria-hidden="true"]');
        const f7 = document.querySelector("div.F7nice");
        return {
          rating: ratingEl ? ratingEl.textContent.trim() : null,
          countText: f7 ? f7.textContent : null,
        };
      })
      .catch(() => ({ rating: null, countText: null }));

    // Buka tab "Ulasan" kalau belum terbuka.
    const openReviewsTab = async () => {
      await page
        .evaluate(() => {
          const tab = [
            ...document.querySelectorAll('button[role="tab"], a[role="tab"]'),
          ].find((el) =>
            /ulasan|review/i.test(
              el.getAttribute("aria-label") || el.textContent || "",
            ),
          );
          if (tab) tab.click();
        })
        .catch(() => {});
    };

    await openReviewsTab();

    // Tunggu kartu ulasan muncul; kalau belum, coba klik tab sekali lagi.
    let hasReviews = await page
      .waitForSelector("[data-review-id]", { timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    if (!hasReviews) {
      await openReviewsTab();
      hasReviews = await page
        .waitForSelector("[data-review-id]", { timeout: 8000 })
        .then(() => true)
        .catch(() => false);
    }
    await sleep(hasReviews ? 900 : 300);

    // Scroll panel ulasan supaya lebih banyak yang ter-render.
    for (let i = 0; i < 5; i += 1) {
      await page
        .evaluate(() => {
          const panes = [
            ...document.querySelectorAll('div[role="main"], div.m6QErb'),
          ];
          const pane = panes.find(
            (el) => el.scrollHeight > el.clientHeight + 300,
          );
          if (pane) pane.scrollBy(0, 1800);
        })
        .catch(() => {});
      await sleep(700);
    }

    const data = await page.evaluate((max) => {
      const nodes = [...document.querySelectorAll("[data-review-id]")].filter(
        (node) =>
          node.querySelector('span[aria-label*="bintang" i], span[aria-label*="star" i]'),
      );

      const reviews = nodes.slice(0, max).map((node) => {
        const ratingEl = node.querySelector(
          'span[aria-label*="bintang" i], span[aria-label*="star" i]',
        );
        const ratingLabel = ratingEl
          ? ratingEl.getAttribute("aria-label") || ""
          : "";
        const ratingMatch = ratingLabel.match(/([1-5])/);

        const textEl = node.querySelector(
          '[class*="wiI7pd"], [class*="MyEned"] span, [class*="MyEned"]',
        );
        const authorEl = node.querySelector('[class*="d4r55"]');
        const avatarEl = node.querySelector('img[alt]');
        const dateEl = node.querySelector('[class*="rsqaWe"]');
        const metaEl = node.querySelector('[class*="RfnDt"]');

        const rawAuthor =
          (authorEl && authorEl.textContent) ||
          (avatarEl && avatarEl.getAttribute("alt")) ||
          "";

        return {
          author:
            String(rawAuthor).replace(/^Foto\s+/i, "").trim() || null,
          rating: ratingMatch ? Number(ratingMatch[1]) : null,
          date: dateEl ? dateEl.textContent.trim() : null,
          meta: metaEl ? metaEl.textContent.trim() : null,
          text: textEl ? (textEl.textContent || "").trim() : null,
        };
      });

      const tabLabel =
        [...document.querySelectorAll('button[role="tab"]')]
          .map((el) => el.getAttribute("aria-label") || el.textContent || "")
          .find((label) => /ulasan|review/i.test(label)) || "";
      const ratingEl = document.querySelector('div.F7nice span[aria-hidden="true"]');

      return {
        reviews,
        reviewCountText: tabLabel,
        rating: ratingEl ? ratingEl.textContent.trim() : null,
      };
    }, limit);

    const seen = new Set();
    result.reviews = data.reviews
      .filter((r) => r.text || r.author)
      .filter((r) => {
        const key = `${r.author}|${r.text}|${r.date}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    result.reviewCount =
      parseReviewCount(header.countText) ??
      parseReviewCount(data.reviewCountText);
    result.rating = parseRating(header.rating) ?? parseRating(data.rating);
  } catch {
    /* biarkan kosong */
  }

  return result;
}

