/** Singleton browser Puppeteer untuk server (hemat memori & waktu start). */
import { openBrowser, type ChromeBrowser } from "./core.js";

let browserPromise: Promise<ChromeBrowser> | null = null;

export async function getBrowser(): Promise<ChromeBrowser> {
  if (browserPromise) {
    const browser = await browserPromise.catch(() => null);
    if (browser && browser.connected) return browser;
  }

  const promise = openBrowser({ headless: true });
  browserPromise = promise;

  try {
    return await promise;
  } catch (error) {
    browserPromise = null;
    throw error;
  }
}

export async function closeBrowser(): Promise<void> {
  const existing = browserPromise;
  browserPromise = null;
  if (!existing) return;
  const browser = await existing.catch(() => null);
  await browser?.close().catch(() => {});
}
