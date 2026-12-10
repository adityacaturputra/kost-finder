/**
 * Google Maps search feed scraping (scrolling and card extraction).
 */
import { sleep } from "./constants.mjs";
import { dismissConsent, isLowMemoryMode } from "./browser-launch.mjs";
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
const FEED_ANCHOR_SELECTOR = 'div[role="feed"] a[href*="/maps/place/"]';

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
  const cards = await page.$$eval(FEED_ANCHOR_SELECTOR, (anchors) =>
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

  const hasFeed = await page
    .waitForSelector(FEED_SELECTOR, { timeout: 20000 })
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
    await sleep(1100, signal);
    if (signal?.aborted) break;

    const count = await page.$$eval(FEED_ANCHOR_SELECTOR, (els) => els.length);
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
