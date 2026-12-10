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
