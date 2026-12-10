/**
 * Google Maps place review scraping.
 */
import { sleep } from "./constants.mjs";
import { dismissConsent } from "./browser-launch.mjs";
import { cleanPlaceUrl, parseRating, parseReviewCount } from "./extract.mjs";

/** Purely remove empty and duplicate reviews deterministically. */
export function dedupeReviews(reviews) {
  const seen = new Set();
  return reviews
    .filter((review) => review.text || review.author)
    .filter((review) => {
      const key = `${review.author}|${review.text}|${review.date}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function clickReviewsTab(page) {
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
}

/** Fetch reviews for a single place for the web app detail panel. */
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

    // Capture rating and review count BEFORE switching tabs (elements disappear afterward).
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

    await clickReviewsTab(page);

    let hasReviews = await page
      .waitForSelector("[data-review-id]", { timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    if (!hasReviews) {
      await clickReviewsTab(page);
      hasReviews = await page
        .waitForSelector("[data-review-id]", { timeout: 8000 })
        .then(() => true)
        .catch(() => false);
    }
    await sleep(hasReviews ? 900 : 300);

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
          node.querySelector(
            'span[aria-label*="bintang" i], span[aria-label*="star" i]',
          ),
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
        const avatarEl = node.querySelector("img[alt]");
        const dateEl = node.querySelector('[class*="rsqaWe"]');
        const metaEl = node.querySelector('[class*="RfnDt"]');

        const rawAuthor =
          (authorEl && authorEl.textContent) ||
          (avatarEl && avatarEl.getAttribute("alt")) ||
          "";

        return {
          author: String(rawAuthor).replace(/^Foto\s+/i, "").trim() || null,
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

    result.reviews = dedupeReviews(data.reviews);
    result.reviewCount =
      parseReviewCount(header.countText) ??
      parseReviewCount(data.reviewCountText);
    result.rating = parseRating(header.rating) ?? parseRating(data.rating);
  } catch {
    /* leave empty if reviews fail to load */
  }

  return result;
}
