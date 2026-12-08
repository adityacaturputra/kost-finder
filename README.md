# Kost Finder

Aplikasi pencarian kosan dari Google Maps dengan arsitektur **monorepo (`client`, `server`, `shared`, `tools/kos-finder`)** menggunakan pnpm workspaces dan **streaming hasil secara real-time via Server-Sent Events (SSE)**.

UI mempertahankan style portfolio: font Inter, Tailwind CSS, warna `#EEEEEE`, `#476072`, dan `#548CA8`, beserta kartu, filter, dan panel detail yang sama.

## Struktur Monorepo

```text
client/            Frontend Next.js (tanpa Puppeteer, hit ke server via NEXT_PUBLIC_BACKEND_URL)
server/            Backend Express + Puppeteer + SSE streaming + antrean & batas concurrency
shared/            Package @kost-finder/shared (tipe, konstanta, kontrak & reducer event SSE)
tools/kos-finder/  CLI dan core scraping logic bersama (dipakai CLI maupun server)
```

Karena `client/` dan `server/` sudah dipisahkan, keduanya dapat di-deploy secara terpisah (mis. `client/` di Vercel/CDN, `server/` di VPS/container Node.js yang memiliki Chrome/Chromium).

## Kebutuhan

- Node.js 24+ (`nvm use` mengikuti `.nvmrc`) dan `pnpm` 10+.
- Chrome atau Chromium pada mesin `server` untuk pencarian langsung dan pengambilan ulasan.

## Menjalankan Lokal

```bash
nvm use
pnpm install
cp .env.example .env
pnpm dev
```

- Client (Next.js): <http://localhost:3000>
- Preview data contoh (tanpa perlu server/Chrome): <http://localhost:3000/demo>
- Server (Express + SSE): <http://localhost:3001> (`GET /health`)
- Path lama `/kos` dan `/kos/demo` dialihkan ke `/` dan `/demo`.

Menjalankan secara terpisah:

```bash
pnpm dev:server
pnpm dev:client
```

## Streaming SSE & Efisiensi

Saat pencarian dimulai (`POST /api/kos/jobs`), client membuka koneksi SSE (`GET /api/kos/jobs/:id/stream`) alih-alih melakukan polling berulang:

- **Pembaruan inkremental**: begitu kosan ditemukan saat scrolling Google Maps, event `item` (`mode: "found"`) langsung dikirim dan tampil di UI; saat fase pengayaan detail selesai untuk tiap item, event `item` (`mode: "updated"`) memperbarui kartu yang bersangkutan tanpa mengirim ulang seluruh daftar.
- **Reconnect & pembersihan koneksi**: setiap event membawa `id` sekuensial (`Last-Event-ID`) agar reconnect hanya memutar ulang event yang terlewat, dilengkapi heartbeat setiap 15 detik, dan otomatis melepas listener saat tab ditutup atau job selesai/dibatalkan (`DELETE /api/kos/jobs/:id`).
- **Batas beban server**: beban utama berada pada Chrome/Puppeteer, bukan SSE. Server membatasi eksekusi secara default:
  - `MAX_CONCURRENT_JOBS=2` (maksimal 2 job scraping aktif bersamaan; selebihnya antre FIFO)
  - `MAX_QUEUED_JOBS=5` (antrean penuh dibalas `429`)
  - `ENRICH_CONCURRENCY=3` (tab Puppeteer paralel per job saat pengayaan detail)
  - `MAX_SSE_CLIENTS_PER_JOB=10` (maksimal koneksi SSE aktif per job)

## Pemeriksaan, Tes, dan Build

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## CLI

```bash
pnpm run find --help
pnpm run find --lookup "Tebet Jakarta" --max-distance 3000
```

Panduan CLI lengkap: [tools/kos-finder/README.md](tools/kos-finder/README.md).

## Deployment Gratis (Vercel + Hugging Face Spaces)

1. **Server (`server/`) di Hugging Face Spaces (Docker SDK — Free 2 vCPU, 16 GB RAM)**:
   - Buat Space baru di Hugging Face dengan SDK **Docker** (blank template).
   - Repo ini sudah menyertakan [`Dockerfile`](Dockerfile) (Node 24 + Chromium + port `7860` + user non-root UID 1000) dan [`.dockerignore`](.dockerignore) di root, serta template frontmatter di [`deploy/huggingface/README.md`](deploy/huggingface/README.md).
   - Push repo ke Space (gunakan frontmatter YAML dari `deploy/huggingface/README.md` pada `README.md` di repo Space).
   - Di **Space Settings → Variables**, tambahkan `FRONTEND_ORIGINS`:
     ```text
     FRONTEND_ORIGINS=https://your-app.vercel.app,https://your-app-*.vercel.app,http://localhost:3000
     ```
   - URL backend akan berbentuk `https://<username>-<space-name>.hf.space`.
2. **Client (`client/`) di Vercel Free (Hobby)**:
   - Import repo GitHub ke Vercel dan atur **Root Directory** ke `client`.
   - Set environment variable `NEXT_PUBLIC_BACKEND_URL=https://<username>-<space-name>.hf.space`.
   - Saat Space sedang *sleep* (idle ~48 jam), indikator status di pojok kanan atas UI akan otomatis mengirim ping `/health`, menampilkan **Menyalakan server…** (loading kuning), lalu berubah **hijau (Server aktif)** begitu container siap.

## Catatan & Batasan

- Job masih disimpan di memori proses server: restart menghapus progres/hasil in-memory, dan multi-instance tidak berbagi job.
- API belum memiliki autentikasi atau rate limit per IP; tambahkan kontrol akses sebelum membuka server ke publik.
- Patuhi ketentuan layanan sumber data; untuk produksi skala besar, gunakan Google Places API resmi.
