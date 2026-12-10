/** Singleton Puppeteer browser manager with idle auto-close and crash recovery. */
import { openBrowser, type ChromeBrowser } from "./core.js";
import { isEnvFlagEnabled, parseEnvInt } from "./env.js";

let browserPromise: Promise<ChromeBrowser> | null = null;
let activeUsers = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

function resolveIdleTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const defaultMs = isEnvFlagEnabled(env.CHROME_LOW_MEMORY) ? 90_000 : 0;
  return parseEnvInt(
    env.IDLE_BROWSER_TIMEOUT_MS,
    defaultMs,
    0,
    1000 * 60 * 60,
  );
}

function clearIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function scheduleIdleClose() {
  clearIdleTimer();
  const timeoutMs = resolveIdleTimeoutMs();
  if (timeoutMs <= 0 || activeUsers > 0 || !browserPromise) return;

  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (activeUsers === 0) {
      void closeBrowser();
    }
  }, timeoutMs);
  idleTimer.unref?.();
}

export async function getBrowser(): Promise<ChromeBrowser> {
  clearIdleTimer();

  if (browserPromise) {
    const browser = await browserPromise.catch(() => null);
    if (browser && browser.connected) return browser;
    browserPromise = null;
  }

  const promise = openBrowser({ headless: true });
  browserPromise = promise;

  try {
    const browser = await promise;
    browser.once("disconnected", () => {
      if (browserPromise === promise) {
        browserPromise = null;
      }
      clearIdleTimer();
    });
    return browser;
  } catch (error) {
    if (browserPromise === promise) {
      browserPromise = null;
    }
    throw error;
  }
}

export async function acquireBrowser(): Promise<ChromeBrowser> {
  activeUsers += 1;
  clearIdleTimer();
  try {
    return await getBrowser();
  } catch (error) {
    activeUsers = Math.max(0, activeUsers - 1);
    scheduleIdleClose();
    throw error;
  }
}

export function releaseBrowser(): void {
  activeUsers = Math.max(0, activeUsers - 1);
  if (activeUsers === 0) {
    scheduleIdleClose();
  }
}

export async function closeBrowser(): Promise<void> {
  clearIdleTimer();
  const existing = browserPromise;
  browserPromise = null;
  if (!existing) return;
  const browser = await existing.catch(() => null);
  await browser?.close().catch(() => {});
}
