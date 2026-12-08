---
title: Kost Finder Server
emoji: 🏠
colorFrom: blue
colorTo: gray
sdk: docker
app_port: 7860
---

# Kost Finder Server (Hugging Face Spaces)

Backend Express + Puppeteer (Chromium) + Server-Sent Events (SSE) untuk Kost Finder.

## Environment Variables (Space Settings → Variables)

Atur minimal `FRONTEND_ORIGINS` agar frontend Vercel diizinkan oleh CORS:

```text
FRONTEND_ORIGINS=https://your-app.vercel.app,https://your-app-*.vercel.app,http://localhost:3000
```

Opsional:

```text
MAX_CONCURRENT_JOBS=2
MAX_QUEUED_JOBS=5
ENRICH_CONCURRENCY=3
MAX_SSE_CLIENTS_PER_JOB=10
```

## Endpoints

- `GET /` dan `GET /health` — status server & statistik job/SSE
- `POST /api/kos/geocode` — cari koordinat lokasi acuan
- `POST /api/kos/jobs` — buat job pencarian kosan
- `GET /api/kos/jobs/:id/stream` — live streaming SSE
- `DELETE /api/kos/jobs/:id` — batalkan job
- `POST /api/kos/detail` — detail + ulasan satu kosan
- `POST /api/kos/export` — export Markdown / JSON
