/**
 * Single-place detail scraping and origin geocoding via Google Maps / Nominatim.
 */
import { sleep } from "./constants.mjs";
import { dismissConsent, isBlocked } from "./browser-launch.mjs";
import {
  addressFromCard,
  cleanPlaceUrl,
  coordsFromUrl,
  formatAddress,
  normalizePhone,
  normalizeWhatsAppUrl,
  parseRating,
  parseReviewCount,
} from "./extract.mjs";
import { nominatimGeocode } from "./geocode.mjs";

export function createEmptyDetails() {
  return {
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
}

/** Purely normalize raw DOM detail fields into a `KosDetails` object. */
export function normalizePlaceDetails(raw) {
  const waFromWebsite = normalizeWhatsAppUrl(raw.website);
  const photoMatch = String(raw.photoCount ?? "").match(/(\d[\d.]*)\s*(foto|photo)/i);

  return {
    name: raw.name ?? null,
    phone: normalizePhone(raw.phone),
    address: formatAddress(raw.address),
    whatsapp: waFromWebsite,
    website: waFromWebsite ? null : (raw.website ?? null),
    rating: parseRating(raw.rating),
    reviewCount: parseReviewCount(raw.reviewCount),
    category: raw.category ?? null,
    priceRange: raw.priceRange ?? null,
    plusCode: raw.plusCode ? raw.plusCode.replace(/^Plus Codes:\s*/i, "") : null,
    hours: raw.hours ?? null,
    photoCount: photoMatch ? photoMatch[1] : null,
    waChecked: true,
  };
}

/** Open a place detail page and extract all contact and profile metadata. */
export async function readPlaceDetails(page, url) {
  const details = createEmptyDetails();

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

    return normalizePlaceDetails(raw);
  } catch {
    return details;
  }
}

/** Resolve coordinates for a place name or address (used for UI/CLI origin lookup). */
export async function geocodePlace(page, query) {
  const url =
    "https://www.google.com/maps/search/" +
    encodeURIComponent(query) +
    "?hl=id&gl=id";
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await dismissConsent(page);

  if (await isBlocked(page)) {
    return nominatimGeocode(query);
  }

  // Wait for EITHER a search results feed OR a direct single-place redirect (`/maps/place/...` + h1).
  // This avoids a 15-second hang whenever Google Maps resolves directly to one exact place.
  const outcome = await page
    .waitForFunction(
      () => {
        if (document.querySelector('div[role="feed"] a[href*="/maps/place/"]')) {
          return "feed";
        }
        const href = location.href;
        const hasPlaceCoords =
          /!3d-?\d+\.\d+!4d-?\d+\.\d+/.test(href) ||
          /@-?\d+\.\d+,-?\d+\.\d+/.test(href);
        const h1Text = (document.querySelector("h1")?.textContent || "").trim();
        const isDirectPlace =
          href.includes("/maps/place/") &&
          hasPlaceCoords &&
          Boolean(h1Text) &&
          !/^(hasil|results)$/i.test(h1Text);
        if (isDirectPlace) return "place";
        return false;
      },
      { timeout: 15000, polling: 200 },
    )
    .then((handle) => handle.jsonValue())
    .catch(() => null);

  if (outcome === "feed") {
    await sleep(500);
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

  const urlCoords = coordsFromUrl(page.url());
  if (urlCoords) {
    const meta = await page
      .evaluate(() => {
        const h1 = (document.querySelector("h1")?.textContent || "").trim();
        const addrEl = document.querySelector('[data-item-id="address"]');
        const address = addrEl
          ? (addrEl.getAttribute("aria-label") || addrEl.textContent || "").trim()
          : null;
        return {
          label: h1 && !/^(hasil|results)$/i.test(h1) ? h1 : null,
          address,
        };
      })
      .catch(() => ({ label: null, address: null }));

    return {
      label: meta.label || query,
      lat: urlCoords.lat,
      lng: urlCoords.lng,
      url: page.url(),
      address: formatAddress(meta.address),
    };
  }

  return nominatimGeocode(query);
}
