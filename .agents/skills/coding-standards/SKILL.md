---
name: coding-standards
description: >-
  Core engineering standards for all coding tasks in the kost-finder monorepo
  (Next.js 16 client, Express/Puppeteer SSE server, @kost-finder/shared, and CLI tools).
  Use whenever writing or modifying application code under client/, server/, shared/, or tools/.
---

# 💻 Coding Standards Skill

> [!IMPORTANT]
> **MANDATORY PREREQUISITE:**
> 1. Sebelum menulis atau mengubah kode aplikasi di `client/`, `server/`, `shared/`, atau `tools/kos-finder/`, **WAJIB baca dan patuhi [`BESTPRACTICE.md`](../../../BESTPRACTICE.md)**.
> 2. Untuk kode Next.js 16 di `client/`, **cek panduan relevan di `client/node_modules/next/dist/docs/`** sebelum menggunakan API Next.js yang berpotensi mengalami breaking changes.

## Core Architectural Rules
1. **Strict File Shortness (< 100–150 Lines)**:
   - Setiap file komponen harus tetap pendek, fokus, dan mudah dibaca dalam sekali lihat.
   - Begitu sebuah komponen menangani lebih dari satu concern visual (mis. form + toolbar + daftar kartu + panel detail), **segera ekstrak** ke file terpisah di `client/src/components/`.
   - **Orchestrator Pattern**: Parent component (`KosExplorer` / page) cukup memanggil custom hooks dan merangkai child components secara deklaratif.
2. **Monorepo Boundary Discipline**:
   - `shared/src/` (`@kost-finder/shared`): Single Source of Truth untuk tipe, konstanta, kontrak & reducer event SSE. Build `shared` terlebih dahulu bila kontrak berubah (`pnpm build:shared`).
   - `client/src/`: Frontend Next.js 16 (App Router, Tailwind CSS v4) — **tanpa Puppeteer**, komunikasi ke server via `NEXT_PUBLIC_BACKEND_URL` & SSE.
   - `server/src/`: Backend Express + Puppeteer + SSE streaming + antrean & batas concurrency. Jaga route tetap tipis; taruh logika di `server/src/lib/`.
   - `tools/kos-finder/`: CLI dan core scraping logic bersama (dipakai CLI maupun `server/`).
3. **Ergonomic Layout & Container-Defensive UI**:
   - Letakkan aksi utama (form pencarian, progres real-time, kartu hasil) di bagian **atas** viewport.
   - Lindungi container sempit (sidebar, panel detail, mobile 375–430px) dengan `min-w-0`, `overflow-hidden`, dan pola prop `compact?: boolean` untuk toggle/badge multi-opsi.
   - Pertahankan identitas visual Kost Finder (`#EEEEEE`, `#476072`, `#548CA8`, font `Inter`).
4. **DRY, `as const` Dictionaries & Deterministic Contracts**:
   - Gunakan `as const` dictionary + derived type alih-alih raw string union tersebar.
   - Gunakan satu kontrak deterministik via `@kost-finder/shared` — dilarang membuat rantai fallback spekulatif.
   - Selalu bersihkan `EventSource`, `AbortController`, timer, event listener, dan halaman Puppeteer (`finally`).
5. **Verifikasi & Git Commit Policy**:
   - Jalankan verifikasi relevan sebelum selesai: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
   - **DILARANG auto-commit** kode aplikasi (`client/`, `server/`, `shared/`, `tools/`). Biarkan unstaged untuk ditinjau user kecuali diminta eksplisit.

## Compounded Gotchas (Auto-Updated)
*(Tambahkan di sini setiap kali muncul koreksi user, edge case Next.js 16 / Tailwind v4 / SSE / Puppeteer, atau gotcha berulang — ringkas, tanpa secrets, dan beri tahu user bagian yang baru ditambahkan.)*

- **Shared Package Build Order (`@kost-finder/shared`)**: `client/` dan `server/` mengonsumsi output build `@kost-finder/shared`. Saat mengubah file di `shared/src/`, jalankan `pnpm build:shared` (atau perintah root `pnpm lint` / `pnpm typecheck` / `pnpm build`) agar perubahan tipe & runtime langsung terbaca lintas workspace.
- **Tailwind CSS v4 Unlayered Rules (`client/src/app/globals.css`)**: Di Tailwind CSS v4 (`@import "tailwindcss";`), rule CSS yang tidak berada dalam `@layer` akan meng-override utility class Tailwind. Hindari menulis selector global/unlayered yang bentrok dengan utility layout (mis. `button { display: inline-flex; }` atau `.flex-col`).
- **React 19 / Next.js 16 ESLint (`react-hooks/set-state-in-effect`)**: Memanggil `setState()` sinkron di dalam `useEffect` (mis. untuk menyinkronkan flag antar dua custom hook) langsung gagal di `pnpm lint`. Gunakan urutan pemanggilan hook yang tepat atau `useRef` + `useCallback` stabil yang diperbarui di `useEffect` untuk callback lintas-hook tanpa `setState` redundan.
- **English-Only Code Comments**: Seluruh komentar kode (`//`, `/* ... */`, dan JSDoc) di `shared/`, `server/`, `client/`, dan `tools/` wajib ditulis dalam **bahasa Inggris** yang ringkas dan jelas (terpisah dari copy/label UI yang tetap berbahasa Indonesia).
- **Chromium 512 MB RAM OOM Guard (`server/` & `tools/kos-finder/`)**: Di container 512 MB (mis. Render Free), **WAJIB** tutup tab pencarian Fase 1 sebelum `enrichItems` membuka tab Fase 2, matikan WebGL/SwiftShader (`--disable-webgl --disable-software-rasterizer`), blokir asset berat (`image`/`media`/`font`/tile peta), dan recycle tab secara berkala saat `CHROME_LOW_MEMORY=1`.
- **Dual-Runtime Provider Split (Next.js Route Handlers vs Express Chromium)**: Mode `gmaps_api` tidak butuh Chromium, jadi logika Google Places API (New) + TTL cache ditempatkan sekali di `@kost-finder/shared` (`shared/src/gmaps/`) dan diekspos langsung lewat Next.js Route Handlers (`client/src/app/api/kos/*`, `export const dynamic = "force-dynamic"`, single-request `POST` SSE stream yang Vercel Serverless-safe) membaca `GMAPS_API_KEY` dari `client/.env.local` / Vercel Env. Mode `scraper` tetap ke Express `server/`.
- **Google Maps `cleanPlaceUrl` Identity Params (`tools/kos-finder/lib/extract.mjs`)**: URL dari Google Places API (New) memakai query identitas (`?cid=...`, `?q=place_id:...`), bukan hanya path `/maps/place/...`. Jangan pernah memotong seluruh query string dengan `.split("?")[0]` karena Puppeteer akan membuka homepage Maps kosong; pertahankan parameter `cid`, `q`, `query_place_id`, `ftid` dan hanya hapus tracking params (`g_mp`, `entry`, `g_ep`).
- **Maps Demo Key Review Omission**: Google Maps Demo Key (tanpa billing) tetap mengembalikan `rating` & `userRatingCount`, tetapi sengaja mengosongkan `reviews` & `photos`. UI harus membedakan kasus ini dari "tidak ada ulasan" dan menawarkan fallback ke Scraper bila server Express online.
- **Scraper Direct-Place Geocode & Block Visibility (`tools/kos-finder/lib/`)**: Saat Google Maps langsung redirect ke halaman tempat tunggal (`/maps/place/...`), `div[role="feed"]` tidak dirender — tunggu keduanya secara paralel via `waitForFunction` agar tidak hang 15 detik. Selain itu, `collectFromQuery` dan `pipeline.mjs` wajib mengecek `isBlocked(page)` dan melempar `GoogleMapsBlockedError` agar bot-check/CAPTCHA di IP cloud langsung tampil jelas di UI, bukan diam-diam melapor `0 kosan`.
- **`jspdf-autotable` Page-Break Row Split & Link Annotations (`client/src/lib/kos/export-pdf.ts`)**: Default `rowPageBreak: "auto"` memecah satu baris tabel lintas halaman dan memberi `data.row.index = -1` pada baris sambungan sehingga lookup `rows[data.row.index]` di `didDrawCell` gagal dan anotasi `doc.link(...)` hilang. Selalu set `rowPageBreak: "avoid"` agar baris tetap utuh per halaman, dan petakan metadata baris lewat `WeakMap` berbasis `data.row.raw` sebagai fallback aman. Selain itu, sanitasi karakter non-WinAnsi (emoji, `★`, `≥`) sebelum merender dengan font Helvetica standar `jsPDF`.
