# kos-finder — Cari Kosan dari Google Maps (CLI + Webapp)

Satu core logic, dua antarmuka:

| Bagian | Lokasi | Keterangan |
| --- | --- | --- |
| **Core** | `tools/kos-finder/lib/*.mjs` | Semua logika scraping & ekstraksi (dipakai CLI **dan** webapp) |
| **CLI** | `tools/kos-finder/find-kos.mjs` | Wrapper tipis → output Markdown/JSON |
| **Webapp** | `src/app/page.tsx`, `src/app/api/kos/*`, `src/components/kos/*`, `src/lib/kos/*` | UI interaktif di `http://localhost:3000` |

Titik acuan **tidak lagi hardcode ke XL Smart Tower** — bisa nama tempat, alamat,
atau URL Google Maps yang di-paste (lokasi mana pun).

Data yang dikumpulkan per kosan:

| Field | Keterangan |
| ---- | ---------- |
| Nama kos | Nama listing di Google Maps |
| Jarak | Jarak garis lurus (haversine) dari titik acuan, meter/km |
| Kategori | Kos-kosan / Rumah kos / Penginapan / Hostel / Wisma, dsb. |
| Nomor telepon | Tombol telepon di halaman detail (`08xx…`) |
| WhatsApp | Link `wa.me` **asli** bila pemilik mengisi field *Situs Web* dengan WA; kalau tidak, diturunkan dari nomor seluler |
| Website | Situs web listing (Mamikos, Rukita, Cove, dsb.) |
| Rating & jumlah ulasan | Rating bintang Google Maps |
| Komentar/ulasan | Daftar ulasan (penulis, bintang, tanggal, teks) — diambil on-demand |
| Sesuai permintaan | Alamat, Plus Code, jam buka, kisaran harga, jumlah foto, koordinat |
| Link | URL Google Maps tempat tersebut |

## Menjalankan Webapp

```bash
# di root repo
npm install        # sudah termasuk puppeteer-core untuk API route
npm run dev
```

Buka **http://localhost:3000** (link “KOS FINDER” di navbar).

Alur UI:

1. Isi **lokasi acuan** (contoh: `Tebet Jakarta`) → klik **Cek lokasi**
   (atau tempel URL Google Maps, koordinatnya langsung dibaca).
2. Atur **radius** dan pilih **kata kunci**.
3. Klik **Cari Kosan** → progres (pencarian → pengambilan detail) tampil live.
4. Hasil muncul sebagai kartu: filter (WhatsApp/telepon/rating), sortir
   (terdekat/rating/ulasan), pencarian teks.
5. Klik kartu → panel detail berisi semua field + tombol **Muat ulasan**
   untuk komentar Google Maps.
6. **Export .md** atau **JSON** kapan saja.

Preview tampilan tanpa scraping (data contoh statis):
**http://localhost:3000/demo**

### Endpoint API

| Method | Path | Fungsi |
| --- | --- | --- |
| POST | `/api/kos/geocode` | Nama tempat / URL Maps → koordinat |
| POST | `/api/kos/jobs` | Mulai job pencarian (background) |
| GET | `/api/kos/jobs` | Daftar job terakhir |
| GET | `/api/kos/jobs/[id]` | Progres + hasil (`?items=0` untuk polling ringan) |
| POST | `/api/kos/detail` | Detail + ulasan satu tempat (`{ url, limit }`) |
| POST | `/api/kos/export` | Unduh Markdown/JSON (`{ items, origin, maxDistance, format }`) |

## Menjalankan CLI

```bash
cd tools/kos-finder
npm install          # sekali saja (puppeteer-core ± 2 MB, browser tidak diunduh)

# default: XL Smart Tower, radius 5 km
node find-kos.mjs

# lokasi lain lewat nama tempat
node find-kos.mjs --lookup "Tebet Jakarta" --max-distance 3000

# lokasi lain lewat koordinat
node find-kos.mjs --origin -6.3608,106.8272 --max-distance 2000

# lanjutkan detail yang sudah ada / render ulang
node find-kos.mjs --resume
node find-kos.mjs --render-only
```

Output default: `out/kos-list.md` + `out/kos-list.json`.

Kebutuhan: Node.js ≥ 20 dan Chrome/Chromium terpasang (auto-deteksi; override
dengan `--chrome <path>` atau env `CHROME_PATH`).

### Opsi CLI

| Opsi | Default | Fungsi |
| ---- | ------- | ------ |
| `--lookup <nama>` | – | Cari koordinat dari nama tempat → jadi titik acuan |
| `--origin <lat,lng>` | XL Smart Tower | Titik acuan manual |
| `--max-distance <m>` | `5000` | Radius maksimum dari titik acuan |
| `--limit <n>` | `10000` | Maksimum listing yang detailnya diambil |
| `--concurrency <n>` | `3` | Tab Chrome paralel saat ambil detail |
| `--zoom <n>` | `15` | Zoom peta Google Maps saat pencarian |
| `--queries <a,b,c>` | daftar bawaan | Kata kunci pencarian dipisah koma |
| `--out <file.md>` | `out/kos-list.md` | Lokasi output Markdown |
| `--json <file.json>` | `out/kos-list.json` | Lokasi output JSON |
| `--bbox <n,s,w,e>` | dari radius | Batas wilayah (utara, selatan, barat, timur) |
| `--include-non-kos` | mati | Ikutkan hasil non-kos (hotel, apartemen, dsb.) |
| `--resume` | mati | Lanjutkan dari checkpoint JSON |
| `--refresh` | mati | Paksa ambil ulang semua detail |
| `--render-only` | mati | Render ulang Markdown dari JSON (tanpa browser) |
| `--inspect <url>` | – | Bedah satu URL tempat, cetak hasil ekstraksi (debug) |
| `--debug` | mati | Cetak ringkasan hasil sebelum/sesudah filter |
| `--chrome <path>` | auto | Path binary Chrome/Chromium |
| `--show` | mati | Tampilkan jendela Chrome |
| `-h, --help` | – | Bantuan |

## Struktur Core (`lib/`)

| File | Isi |
| --- | --- |
| `constants.mjs` | Titik acuan default, daftar kata kunci, bbox, helper timeout |
| `geo.mjs` | Haversine, format jarak, cek bbox |
| `extract.mjs` | Parser nomor telepon/WA, alamat, kategori, rating, koordinat |
| `geocode.mjs` | Geocoding fallback via Nominatim (nama wilayah) |
| `scraper.mjs` | Buka Chrome, cari (feed), detail tempat, ulasan, geocode |
| `pipeline.mjs` | `searchKos()` + `enrichItems()` + serialisasi |
| `markdown.mjs` | Render laporan Markdown |


## Cara Kerja Singkat

1. Untuk setiap kata kunci, tool membuka
   `https://www.google.com/maps/search/<query>/@<lat>,<lng>,<zoom>z`.
2. Panel hasil di-scroll sampai habis, lalu setiap kartu (`a[href*="/maps/place/"]`)
   diambil nama, URL, rating, dan teks kartunya.
3. Koordinat diambil dari URL tempat (`!3d<lat>!4d<lng>`), lalu jarak dihitung
   dengan formula **haversine** terhadap titik acuan.
4. Hasil difilter: hanya kategori kosan, `distance <= max-distance`, dan berada di
   dalam bbox (default: lingkaran radius), lalu dideduplikasi.
5. Tiap tempat dibuka halaman detailnya untuk mengambil telepon
   (`[data-item-id^="phone:tel:"]`), alamat, **website** (`[data-item-id^="authority"]`),
   rating, jumlah ulasan, plus code, jam buka, dan harga. Bila website-nya berupa
   `wa.me/…`, link itu dipakai sebagai WhatsApp resmi.
6. Ulasan (komentar) diambil on-demand: klik tab “Ulasan”, scroll panel, lalu
   ambil penulis/bintang/tanggal/teks.
7. Diurutkan dari yang terdekat, lalu ditulis ke Markdown + JSON.

## Batasan

- Banyak pemilik kos tidak mencantumkan telepon/website di Google Maps, sehingga
  sebagian field bisa kosong. Tombol **WhatsApp** tetap tersedia bila nomornya
  seluler (`08xx`), karena `wa.me` diturunkan dari nomor telepon.
- Google Maps membatasi ±120 hasil per kata kunci; gunakan beberapa kata kunci
  untuk memperluas cakupan.
- Bila Google membalas halaman kosong/captcha (terlalu banyak request), tool
  mencoba ulang sekali. Tunggu beberapa menit lalu jalankan `--resume`.
- Webapp butuh Chrome terpasang di mesin yang menjalankan server (bukan cocok
  untuk serverless tanpa Chromium).
- Scraping untuk riset pribadi. Untuk produksi/volume besar gunakan
  **Google Places API** resmi.

