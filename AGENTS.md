<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `client/node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# 🛡️ AI Agent Guardrails & Workspace Rules (`AGENTS.md`)

Aturan *always-on* untuk seluruh aktivitas AI di monorepo `kost-finder` (`client/`, `server/`, `shared/`, `tools/kos-finder/`). Prinsip utama: **cegah kebocoran secrets, jaga arsitektur modular, gunakan *progressive disclosure* lewat skills, kelola context window dengan disiplin, dan terapkan *auto compound engineering*.**

## 1. Keamanan Secrets & Portabilitas Tautan
- **Zero Secret Leak:** Dilarang membaca, mencetak, atau men-commit nilai sensitif dari `.env*` (termasuk `.env`, `.env.local`, API keys, proxy credentials, atau token). Masking otomatis menjadi `[REDACTED]` jika muncul di output atau prompt. Hanya `.env.example` yang boleh di-commit.
- **Relative Markdown Links:** Dilarang memakai `file:///Users/...` di file `.md` repo — wajib gunakan relative path portabel sesuai [`workspace-authoring`](.agents/skills/workspace-authoring/SKILL.md).

## 2. Kebijakan Git Auto-Commit
- ❌ **DILARANG Auto-Commit (App & Infra Code):** Semua perubahan kode aplikasi (`client/`, `server/`, `shared/`, `tools/kos-finder/`), styling, test, Dockerfile, maupun konfigurasi **wajib dibiarkan unstaged/uncommitted** untuk ditinjau user terlebih dahulu, kecuali user secara eksplisit meminta commit.
- ✅ **Commit Hanya Atas Permintaan User:** Sebelum commit, pastikan verifikasi relevan (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`) lulus tanpa warning/error.

## 3. Skill Routing (*Progressive Disclosure*)
Jangan menebak prosedur panjang — baca skill terkait saat tugasnya muncul:

| Jenis Tugas | Skill Wajib Dibaca | Referensi Mendalam |
| :--- | :--- | :--- |
| **Coding, UI, API/SSE, Scraper, Refactor, Bugfix** | [`coding-standards`](.agents/skills/coding-standards/SKILL.md) | [`BESTPRACTICE.md`](BESTPRACTICE.md) |
| **Menulis / Merapikan `.md` & Skill** | [`workspace-authoring`](.agents/skills/workspace-authoring/SKILL.md) | — |
| **Context Hygiene, Handoff New Chat, Compound Engineering** | [`session-handover`](.agents/skills/session-handover/SKILL.md) | — |

## 4. Session Hygiene, `.tmp/` & Auto Compound Engineering
- **Anti-Mega-Session & Auto New-Thread Handover:** Jika sesi mulai panjang (**~30–40 prompt**, sudah beberapa kali compaction, konteks terasa berat, atau berpindah ke sub-task besar baru), **wajib ingatkan user untuk pindah ke New Chat** dan langsung buatkan file handoff terstruktur di `.tmp/HANDOVER-<topik>-YYYY-MM-DD_HHMM.md` beserta *copy-paste prompt* siap pakai (lihat [`session-handover`](.agents/skills/session-handover/SKILL.md)).
- **Folder Temp (`.tmp/`):** Simpan skrip eksperimen, scratch data, rencana sementara (`PLAN-*.md`), atau file handoff di **`.tmp/`** (gitignored), bukan di root repo.
- **Hemat Turn & Subagent:** Batch pemanggilan tool independen dalam satu turn; delegasikan penelusuran codebase luas ke subagent `research` agar context window utama tetap bersih. Untuk tugas masif/paralel, gunakan pola *shard-per-subagent* di `.tmp/` agar nol merge conflict.
- **Auto Compound Engineering (Self-Updating Skills):** Setiap kali terjadi koreksi user, *back-and-forth*, atau ditemukan *gotcha* teknis baru yang berpotensi terulang, **langsung tulis ringkasan pelajarannya** ke `.agents/skills/<skill>/SKILL.md` terkait (ringkas, tanpa secrets) dan **beri tahu user di akhir respons** bagian apa yang baru diperbarui.

## 5. Checklist Pra-Output Wajib
- [ ] Tidak ada `.env*`, token, atau kredensial yang bocor ke output/kode?
- [ ] Semua tautan markdown di repo memakai relative path portabel (tanpa `file:///Users/...`)?
- [ ] Perubahan kode aplikasi tidak di-auto-commit, dan skrip/handoff sementara disimpan di `.tmp/`?
- [ ] Pelajaran baru (*gotcha*/koreksi) sudah di-*compound-engineer* ke skill terkait, dan sesi panjang sudah diingatkan untuk handoff ke New Chat?
