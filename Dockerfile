# ==============================================================================
# Kost Finder Server — Docker image untuk Hugging Face Spaces (Docker SDK)
# Menjalankan Express + Puppeteer (Chromium) + SSE di port 7860 sebagai UID 1000.
# ==============================================================================
FROM node:24-bookworm-slim AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    chromium \
    dumb-init \
    fonts-liberation \
    fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable \
  && corepack prepare pnpm@10.33.0 --activate

WORKDIR /app

# Salin manifest workspace agar layer dependency dapat di-cache.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY shared/package.json ./shared/package.json
COPY server/package.json ./server/package.json
COPY client/package.json ./client/package.json
COPY tools/kos-finder/package.json ./tools/kos-finder/package.json

# Instal hanya dependency yang dibutuhkan oleh server (+ shared & kos-finder core).
RUN pnpm install --frozen-lockfile --filter kost-finder-server...

# Salin source code yang dibutuhkan server (tanpa client).
COPY shared ./shared
COPY server ./server
COPY tools/kos-finder ./tools/kos-finder

RUN pnpm --filter @kost-finder/shared build \
  && pnpm --filter kost-finder-server build \
  && chown -R node:node /app

# Hugging Face Spaces menjalankan container sebagai user non-root (UID 1000 = `node`).
USER node

ENV NODE_ENV=production \
  HOST=0.0.0.0 \
  PORT=7860 \
  CHROME_PATH=/usr/bin/chromium \
  CHROME_NO_SANDBOX=1 \
  CHROME_LOW_MEMORY=1 \
  CHROME_MAX_SCROLLS=16 \
  IDLE_BROWSER_TIMEOUT_MS=90000 \
  MAX_CONCURRENT_JOBS=1 \
  MAX_QUEUED_JOBS=3 \
  ENRICH_CONCURRENCY=1 \
  NODE_OPTIONS="--max-old-space-size=128"

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 7860) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["node", "server/dist/index.js"]
