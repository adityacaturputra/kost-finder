/**
 * Google Maps search feed scraping (scrolling and card extraction).
 */
import { sleep } from "./constants.mjs";
import {
  GoogleMapsBlockedError,
  dismissConsent,
  isBlocked,
  isLowMemoryMode,
} from "./browser-launch.mjs";
import {
  addressFromCard,
  categoryFromCard,
  cleanName,
  cleanPlaceUrl,
  parseRating,
  parseReviewCount,
  phoneFromText,
} from "./extract.mjs";

const FEED_SELECTOR = 'div[role="feed"]';
const PLACE_ANCHOR_SELECTOR =
  'div[role="feed"] a[href*="/maps/place/"], div[role="main"] a[href*="/maps/place/"]';

export function resolveMaxScrolls(env = process.env) {
  const configured = Number(env.CHROME_MAX_SCROLLS);
  if (Number.isFinite(configured) && configured >= 3 && configured <= 60) {
    return Math.floor(configured);
  }
  return isLowMemoryMode(env) ? 16 : 45;
}

/** Purely transform raw Google Maps DOM cards into parsed card records. */
export function mapRawCards(cards) {
  return cards.map((card) => {
    const name = cleanName(card.name);
    const rating = parseRating(
      card.cardText.split("\n").find((line) => /^\d[,.]\d/.test(line.trim())),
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

export async function readFeedCards(page) {
  const cards = await page.$$eval(PLACE_ANCHOR_SELECTOR, (anchors) => {
    const seen = new Set();
    const rows = [];
    for (const anchor of anchors) {
      const href = anchor.href || "";
      if (!href || seen.has(href)) continue;
      seen.add(href);
      const card =
        anchor.closest('div[role="feed"] > div') ??
        anchor.closest('div[role="article"]') ??
        anchor.closest("div") ??
        anchor.parentElement;
      rows.push({
        name: (anchor.getAttribute("aria-label") || "").trim(),
        url: href,
        cardText: card ? card.innerText.trim() : "",
      });
    }
    return rows;
  });
  return mapRawCards(cards);
}

/** Extract a single card when Google Maps redirects directly to a single place page. */
async function readDirectPlaceCard(page) {
  const href = page.url();
  if (!href.includes("/maps/place/")) return [];
  const raw = await page
    .evaluate((pageUrl) => {
      const name = (document.querySelector("h1")?.textContent || "").trim();
      if (!name || /^(hasil|results)$/i.test(name)) return null;
      const main = document.querySelector('div[role="main"]');
      return {
        name,
        url: pageUrl,
        cardText: main ? main.innerText.trim() : document.body.innerText.trim(),
      };
    }, href)
    .catch(() => null);
  return raw ? mapRawCards([raw]) : [];
}

/** Scroll the search feed until exhausted, then return all extracted place cards. */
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
  if (await isBlocked(page)) {
    throw new GoogleMapsBlockedError();
  }

  const readyState = await page
    .waitForFunction(
      (feedSel, anchorSel) => {
        if (document.querySelector(feedSel) || document.querySelector(anchorSel)) {
          return "feed";
        }
        if (location.href.includes("/maps/place/") && document.querySelector("h1")) {
          return "place";
        }
        return false;
      },
      { timeout: 20000, polling: 250 },
      FEED_SELECTOR,
      PLACE_ANCHOR_SELECTOR,
    )
    .then((handle) => handle.jsonValue())
    .catch(() => null);

  if (signal?.aborted) return [];
  if (!readyState) {
    if (await isBlocked(page)) {
      throw new GoogleMapsBlockedError();
    }
    return [];
  }
  if (readyState === "place") {
    return readDirectPlaceCard(page);
  }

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
    await sleep(1100, signal);
    if (signal?.aborted) break;

    const count = await page.$$eval(PLACE_ANCHOR_SELECTOR, (els) => els.length);
    if (count === previous) {
      stable += 1;
      if (stable >= 3) break;
    } else {
      stable = 0;
      previous = count;
      if (typeof onCards === "function") {
        const batch = await readFeedCards(page).catch(() => []);
        if (batch.length > 0) onCards(batch);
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
