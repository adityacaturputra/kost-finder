/**
 * Streaming SSE reader for Next.js `POST /api/kos/search` Route Handler.
 * Parses standard `@kost-finder/shared` SSE frames from a Fetch `ReadableStream`.
 */
import {
  KOS_SSE_EVENT,
  NEXT_KOS_API_PATHS,
  type KosOrigin,
  type KosSseEvent,
} from "@kost-finder/shared";

const VALID_SSE_EVENTS = new Set<string>(Object.values(KOS_SSE_EVENT));

/** Parse complete SSE blocks from a text buffer and return parsed events + leftover buffer. */
export function parseSseBuffer(buffer: string): {
  events: KosSseEvent[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remainder = blocks.pop() ?? "";
  const events: KosSseEvent[] = [];

  for (const rawBlock of blocks) {
    const block = rawBlock.trim();
    if (!block) continue;

    let eventName = "";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith(":") || line.startsWith("id:") || line.startsWith("retry:")) {
        continue;
      }
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (!eventName || !VALID_SSE_EVENTS.has(eventName) || dataLines.length === 0) {
      continue;
    }

    try {
      const data = JSON.parse(dataLines.join("\n"));
      events.push({ event: eventName, data } as KosSseEvent);
    } catch {
      // Ignore malformed JSON frames safely.
    }
  }

  return { events, remainder };
}

export interface StreamNextSearchInput {
  origin: KosOrigin;
  maxDistance: number;
  queries: readonly string[];
  wideSearch?: boolean;
}

/** Open a streaming POST SSE search against Next.js `/api/kos/search` (zero Chromium needed). */
export async function streamNextKosSearch(
  input: StreamNextSearchInput,
  callbacks: {
    onOpen?: () => void;
    onEvent: (event: KosSseEvent) => void;
  },
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(NEXT_KOS_API_PATHS.SEARCH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(payload?.error ?? "Gagal memulai pencarian Google Maps API");
  }

  if (!response.body) {
    throw new Error("Browser tidak mendukung streaming response.");
  }

  callbacks.onOpen?.();

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseBuffer(buffer);
      buffer = parsed.remainder;
      for (const event of parsed.events) {
        callbacks.onEvent(event);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      const parsed = parseSseBuffer(`${buffer}\n\n`);
      for (const event of parsed.events) {
        callbacks.onEvent(event);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
