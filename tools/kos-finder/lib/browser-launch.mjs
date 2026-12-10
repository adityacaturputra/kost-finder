/**
 * Puppeteer browser launch, leak-safe page creation, and consent/captcha guards.
 */
import fs from "node:fs/promises";
import puppeteer from "puppeteer-core";
import { UA, sleep } from "./constants.mjs";

const BLOCKED_RESOURCE_TYPES = new Set(["image", "media", "font", "manifest"]);
const BLOCKED_URL_RE =
  /(\/maps\/vt\?|khms\d*\.google|lh\d\.googleusercontent\.com|streetviewpixels-pa\.googleapis\.com|ggpht\.com|gstatic\.com\/images|maps\.gstatic\.com\/mapfiles|doubleclick\.net|google-analytics\.com)/i;

const NO_SANDBOX_FLAGS = [
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
];

const LOW_MEMORY_FLAGS = [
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
];

const CONSENT_LABELS = [
  "Terima semua",
  "Accept all",
  "Setuju",
  "I agree",
  "Reject all",
  "Tolak semua",
];

/** Error thrown when Google Maps serves a CAPTCHA / bot-block page to the scraper. */
export class GoogleMapsBlockedError extends Error {
  constructor(
    message = "Google Maps membatasi akses scraper (CAPTCHA / unusual traffic). Gunakan mode Google Maps API atau coba lagi beberapa saat lagi.",
  ) {
    super(message);
    this.name = "GoogleMapsBlockedError";
  }
}

/** Returns true when low-memory mode is enabled via `CHROME_LOW_MEMORY`. */
export function isLowMemoryMode(env = process.env) {
  return env.CHROME_LOW_MEMORY === "1" || env.CHROME_LOW_MEMORY === "true";
}

/** Resolve an installed Chrome/Chromium binary path on the current machine. */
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
      /* try next candidate */
    }
  }
  throw new Error(
    "Chrome/Chromium tidak ditemukan. Set env CHROME_PATH atau pakai opsi --chrome <path>.",
  );
}

/** Launch a headless or headed Puppeteer browser with environment-tuned flags. */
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
    ...(noSandbox ? NO_SANDBOX_FLAGS : []),
    ...(lowMemory ? LOW_MEMORY_FLAGS : []),
  ];

  return puppeteer.launch({ executablePath, headless, args });
}

/** Create a configured page with leak protection if initialization fails. */
export async function createPage(browser) {
  const lowMemory = isLowMemoryMode();
  const page = await browser.newPage();
  try {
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
  } catch (error) {
    await page.close().catch(() => {});
    throw error;
  }
}

/** Dismiss the Google cookie/consent dialog if present and wait for redirect to settle. */
export async function dismissConsent(page) {
  const onConsentPage = page.url().includes("consent.google");
  if (!onConsentPage) {
    const hasDialog = await page
      .$('button[aria-label*="Terima"], button[aria-label*="Accept"], form[action*="consent"]')
      .catch(() => null);
    if (!hasDialog) return;
  }
  for (const label of CONSENT_LABELS) {
    const clicked = await page
      .evaluate((text) => {
        const candidates = [
          ...document.querySelectorAll('button, input[type="submit"]'),
        ];
        const button = candidates.find((el) => {
          const content = (
            el.textContent ||
            el.getAttribute("aria-label") ||
            el.getAttribute("value") ||
            ""
          ).toLowerCase();
          return content.includes(text.toLowerCase());
        });
        if (!button) return false;
        button.click();
        return true;
      }, label)
      .catch(() => false);
    if (clicked) {
      if (onConsentPage) {
        await page
          .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 8000 })
          .catch(() => {});
      }
      await sleep(1000);
      return;
    }
  }
}

/** Detect Google Maps bot-block or CAPTCHA pages. */
export async function isBlocked(page) {
  const url = page.url().toLowerCase();
  if (url.includes("/sorry/") || url.includes("google.com/sorry")) {
    return true;
  }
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
