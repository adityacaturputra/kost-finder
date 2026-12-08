---
name: session-handover
description: >-
  Context window management, anti-mega-session guardrails, automated New Chat handover
  documents in .tmp/, parallel subagent sharding hygiene, and Auto Compound Engineering
  self-updating skill rules. Use when a session grows long, hits compaction, pivots to a
  new major sub-task, or when capturing recurring technical lessons.
---

# 🔄 Context Window Management, Auto Handover & Compound Engineering

Panduan operasional agar sesi agent tetap **tajam, hemat token, anti-degradasi konteks**, dan setiap sesi membuat repo makin pintar melalui **Auto Compound Engineering**.

---

## 🧠 1. Context Window Management (Anti-Mega-Session)

Kualitas penalaran menurun saat thread terlalu panjang atau berulang kali mengalami compaction. Terapkan disiplin berikut:

1. **Batch Parallel Tool Calls:** Gabungkan pemanggilan tool independen (membaca beberapa file, cek git status, dll.) dalam satu turn — hemat turn & hemat konteks.
2. **Isolasi Riset dengan Subagent:** Delegasikan penelusuran codebase yang luas atau membaca banyak log/file ke subagent `research` agar context window utama hanya menerima ringkasan bersih.
3. **Shard-Per-Subagent untuk Tugas Masif/Paralel:**
   - **Dilarang** membiarkan beberapa subagent mengedit file yang sama secara bersamaan.
   - Gunakan pola **Export Shards (`.tmp/<task>/shards/`) -> Parallel Subagents -> Deterministic Validate & Merge** sehingga nol merge conflict dan progres aman bertahap.
4. **Simpan Artefak Sementara di `.tmp/`:** Skrip sekali pakai, scratch output, `PLAN-*.md`, dan `HANDOVER-*.md` **wajib** diletakkan di `.tmp/` (gitignored), bukan mengotori root repo.

---

## 🚦 2. Trigger Wajib Auto New-Thread Handover

Segera proaktif **mengingatkan user untuk pindah ke New Chat** DAN **membuat file handoff** apabila salah satu kondisi berikut terpenuhi:
- Sesi sudah mencapai **~30–40 prompt** atau sudah melewati **2+ kali compaction**.
- Pekerjaan selesai pada satu milestone besar dan akan berpindah ke sub-task / fase besar berikutnya.
- Terjadi perubahan scope/path workspace atau sesi sudah membawa terlalu banyak diff/log lama yang tidak lagi relevan.

---

## 📄 3. Prosedur & Template File Handover

Saat trigger aktif (atau saat user meminta handover):

1. Pastikan folder `.tmp/` ada dan gitignored (`/.tmp/` di `.gitignore`).
2. Buat file `.tmp/HANDOVER-<topik-singkat>-YYYY-MM-DD_HHMM.md` (gunakan relative links, **zero secrets**).
3. Sertakan struktur ringkas berikut:

```markdown
# Handover: <Judul Singkat Topik>

**Tanggal:** YYYY-MM-DD HH:MM WIB
**Baseline Git:** `<commit-hash / branch>` — `<ringkasan status working tree: clean / unstaged files>`
**Status:** <Apa yang sudah selesai vs yang belum dijalankan/diverifikasi>

---

## 1. Ringkasan Pekerjaan & Keputusan Kunci
- **Perubahan utama:** (daftar file terkait memakai relative link `../...`)
- **Keputusan arsitektur / kendala ditemukan:** (ringkas & faktual)
- **Skill diperbarui (Compound Engineering):** (sebutkan skill yang di-update, jika ada)

---

## 2. Kondisi Belum Selesai & Langkah Berikutnya di New Chat
1. Jalankan `git status -s` untuk memverifikasi state working tree.
2. <Langkah konkret berikutnya, mis. jalankan `pnpm lint && pnpm typecheck && pnpm test && pnpm build`>
3. <Target fitur/perbaikan lanjutan>

---

## 3. Prompt Siap-Pakai untuk Thread Baru
Copy-paste pesan ini di New Chat untuk langsung melanjutkan:
> Baca `.tmp/HANDOVER-<topik-singkat>-YYYY-MM-DD_HHMM.md`. Verifikasi status repo saat ini lalu lanjutkan dari langkah pertama di bagian "Langkah Berikutnya di New Chat".
```

4. Di akhir respons chat saat ini, beri tahu user:
   - Alasan disarankan pindah ke New Chat (mis. panjang sesi / pindah fase).
   - Path file handover yang baru dibuat.
   - Prompt copy-paste siap pakai untuk thread baru.

---

## 🧬 4. Auto Compound Engineering (Self-Updating Skills)

Setiap kali dalam sesi terjadi:
- **Koreksi user** atas asumsi, gaya kode, atau alur kerja,
- **Back-and-forth debugging** yang mengungkap akar masalah non-obvious, atau
- **Gotcha teknis berulang** (Next.js 16, Tailwind v4, SSE reconnect, Puppeteer/Chromium, deployment Hugging Face/Vercel, pnpm workspace),

Lakukan langkah berikut **di turn yang sama**:
1. Tulis 1–3 baris pelajaran konkret & dapat dicegah (*root cause -> rule/fix*) ke `.agents/skills/<skill>/SKILL.md` yang relevan (atau buat skill baru jika muncul domain kerja berulang baru).
2. Pastikan ringkas, bebas secrets, dan memakai relative link portabel.
3. **Laporkan secara eksplisit di akhir respons** file skill mana dan poin apa yang baru saja diperbarui agar user selalu punya visibilitas penuh.
