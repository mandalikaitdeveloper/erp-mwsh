# Prodev FG from reference — DESIGN review r4

Date: 2026-11-06
Stage: DESIGN
Reviewed commit: f50fcc81 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous rounds: [r1](2026-11-06-prodev-fg-from-reference-design-r1.md), [r2](2026-11-06-prodev-fg-from-reference-design-r2.md), [r3](2026-11-06-prodev-fg-from-reference-design-r3.md)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Desain belum menyelaraskan aturan kode FG duplikat dengan standar error backend. Desain juga belum menetapkan batas atribut yang disalin, lokasi helper bersama, dan singkatan adopsi saat kode FG tidak memiliki tanda `-`.

Findings:
- id: F1
  severity: medium
  rule: D13, E03
  path: docs/modules/prodev/README.md:197
  evidence: BR24 dan `api.md:52` menetapkan kode FG yang sudah dipakai sebagai 409. Katalog menetapkan pelanggaran unique constraint sebagai 400 (`.agents/skills/backend-dev-flow/references/rules/architecture.md:186-188`). Ini membuat kontrak error yang dirancang bertentangan dengan aturan backend.
  fix: Selaraskan status duplikat dengan E03 dan tentukan pemetaan error untuk kode yang sudah dipakai serta race unique constraint.
- id: F2
  severity: medium
  rule: S10, -
  path: docs/modules/prodev/README.md:196
  evidence: Keputusan pengguna menyebut “Attributes are copied from the reference FG”. BR23 merinci atribut salinan, tetapi tidak menyebut `description`, padahal kolom itu ada pada `FinishGood` (`apps/api/prisma/schema.prisma:388`). Implementasi dapat mengosongkan atau menyalin deskripsi tanpa melanggar teks BR23.
  fix: Tetapkan apakah `description` disalin atau sengaja dikosongkan, lalu masukkan keputusan itu ke BR23 dan acceptance criterion.
- id: F3
  severity: medium
  rule: A02, A08
  path: docs/modules/prodev/README.md:283
  evidence: SOP memerintahkan pemindahan slug helper dan produser antrean sheet ke “a shared place”, tetapi tidak menentukan lokasi yang mematuhi batas arsitektur: `src/lib` tidak boleh memuat kode spesifik fitur, sementara Prodev tidak boleh mengimpor Inventory. Daftar pemanggil antrean juga tidak merinci seluruh penggunaan `fg.service.ts` pada baris 283, 431, 457, 494, 507, dan 564.
  fix: Tetapkan batas modul bersama yang memenuhi A02 dan A08. Daftarkan semua pemanggil slug dan antrean yang perlu berubah, termasuk pemanggil di `fg.service.ts`.
- id: F4
  severity: low
  rule: D10
  path: docs/modules/prodev/api.md:18
  evidence: Singkatan grup adopsi diambil dari teks setelah tanda `-` pertama pada kode FG dengan kode terendah. Untuk grup yang kode FG terendahnya tidak memiliki tanda `-`, nilai default tidak ditentukan.
  fix: Tentukan fallback untuk kode tanpa tanda `-`, dan tambahkan satu kasus acceptance.

Coverage:
- Berkas dan cakupan: AGENTS.md, CLAUDE.md, `docs/product-context.md`; diff utama dan diff perbaikan; review r1–r3; seluruh dokumen Prodev; kode opsi, Projection, FG builder, grouping, soft delete, sheet queue, Prisma, kontrak bersama, dan modal frontend; katalog backend, frontend, serta `docs/DESIGN.md`.
- Integritas — Idempotency: **not found** — create memakai constraint unik grup/kode; edit memakai versi; perubahan tidak mem-posting stok, uang, atau dokumen yang memerlukan key S11.
- Integritas — Race conditions: **not found** — BR19 menetapkan urutan lock Projection → ForecastGroup → FG → RM → Work Order; constraint unik FG mendukung race kode. Skenario yang dirancang meliputi dua save berkode sama dan adopsi bersamaan dengan perubahan FG (AB16, AB18). Tes tidak dijalankan.
- Integritas — N+1: **not found** — BR23 menetapkan satu pembacaan slug per save dan pemilihan kandidat di memori; penulisan parameter, anggota, BOM, dan salinan sales dirancang batch. Daftar endpoint adopsi belum menentukan jumlah query.
- A01 Access control / API1 / API5 / API7: **not found** — endpoint baru memakai `prodev:manage`; tidak ada scope per pengguna atau URL yang diambil server. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: **not found** — batas body Projection 512 KiB tercantum; tidak ada perubahan CORS, header keamanan, atau rute debug.
- A03 Supply chain: **n/a** — tidak ada dependensi baru.
- A04 Cryptography: **n/a** — tidak ada perubahan kriptografi atau kredensial.
- A05 Injection: **not found** — desain tidak menambah SQL mentah, sort dari input, header, atau teks pengguna dalam log.
- A06 Insecure design / API6: **found: F2, F4** — cakupan atribut salinan dan default singkatan belum ditentukan.
- A07 Authentication / API2: **n/a** — alur autentikasi dan sesi tidak berubah.
- A08 Data integrity: **found: F3** — batas bersama untuk helper slug dan antrean sheet belum ditetapkan.
- A09 Logging and alerting: **not found** — BR27 menetapkan log kegagalan enqueue dengan ID FG; tidak ada mekanisme alert baru.
- A10 Exceptional conditions: **found: F1** — status error kode duplikat bertentangan dengan aturan E03.
- API3 Object properties: **found: F2** — daftar atribut server belum menentukan penanganan `description`.
- API4 Resource consumption: **not found** — anggota Projection dibatasi 20; slug dibaca sekali per save. Query endpoint grup adopsi belum dirinci.
- API9 Inventory: **not found** — desain menambah endpoint aplikasi internal, bukan rute publik atau integrasi.
- API10 Third-party APIs: **n/a** — desain tidak mengubah konsumsi API pihak ketiga.

Limitations: Saya tidak dapat memverifikasi klaim data produksi pada README karena akses database produksi tidak tersedia. Saya tidak menjalankan Git, tes, atau gate sesuai instruksi.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted | `rules/architecture.md:186-188` and `rules/api.md:111`: a duplicate (P2002) is 400. The FG builder answers a taken code with a 400 field error (`builder.service.ts:23-24,272`). BR24, `api.md`, `ui.md`, AC23, and AB16 now say 400 with the row path in `details`, for the pre-check and for a P2002 race. |
| F2 (medium) | accepted | `FinishGood.description` is not copied; it stays empty, and the FG page fills it (BR23, AC22). Marked ASSUMPTION in Open questions: the user did not decide it. |
| F3 (medium) | accepted | Locations named in the SOP row: `src/lib/fg-slug.ts` (single and batch slug, A08: no module import) and `src/queues/fg-sheet.queue.ts` (record producer and its payload type), as `src/queues/activity-log.queue.ts` is imported by a module today. Callers listed: slug at `fg.service.ts:239`, `builder.service.ts:82`, `bulk.upsert.ts:124`; enqueue at `fg.service.ts:283,431,457,494,507,564`, `builder.service.ts:253`, `sheet.service.ts:86,119`. |
| F4 (low) | accepted | No `-` in the lowest code → no default abbreviation; step 1 then needs the user to type it. `api.md` and AC24 note it. |
