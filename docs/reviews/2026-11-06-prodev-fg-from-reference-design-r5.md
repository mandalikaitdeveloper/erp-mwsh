# Prodev FG from reference — DESIGN review r5

Date: 2026-11-06
Stage: DESIGN (last round of the cap 5)
Reviewed commit: 92535752 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous rounds: [r1](2026-11-06-prodev-fg-from-reference-design-r1.md) to [r4](2026-11-06-prodev-fg-from-reference-design-r4.md)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Temuan yang diterima pada ronde sebelumnya sudah ditutup. Desain ini masih bertentangan dengan aturan E03, keputusan pengguna tentang atribut FG, dan cakupan BOM untuk FG adopsi.

Findings:
- id: F1
  severity: medium
  rule: E03
  path: docs/modules/prodev/README.md:197
  evidence: BR24 mengizinkan penolakan kode duplikat “from the pre-check or a P2002 race”. E03 melarang pemeriksaan baca sebelum mengandalkan constraint; skenario save bersamaan harus diputuskan oleh unique constraint dan pemetaan P2002.
  fix: Gunakan pemeriksaan skema untuk duplikat dalam request. Biarkan unique constraint menjadi pemeriksaan database, lalu petakan P2002 ke error 400 dengan path baris.
- id: F2
  severity: medium
  rule: S10, API3
  path: docs/modules/prodev/README.md:196
  evidence: Keputusan pengguna menyatakan atribut disalin dari FG referensi, dengan gender dipilih di step 1. BR23 justru mengosongkan `description`; model juga memiliki `reference_distribution_percentage` (`apps/api/prisma/schema.prisma:388,422-428`) yang tidak disebut dalam aturan salinan.
  fix: Tetapkan nilai untuk `description` dan `reference_distribution_percentage` sesuai keputusan atribut salinan. Perbarui BR23 dan AC22 agar menguji seluruh atribut tersebut.
- id: F3
  severity: medium
  rule: BR15, A06
  path: docs/modules/prodev/ui.md:66
  evidence: Step 3 hanya menjanjikan tab untuk “FG baru”, tetapi BR15 mewajibkan pengelolaan BOM setiap anggota Projection. Contoh: anggota grup adopsi memiliki BOM kosong atau BOM berbeda dari FG referensinya; wireframe tidak menyediakan tab untuk melihat atau mengubah BOM anggota itu.
  fix: Nyatakan bahwa step 3 menampilkan tab untuk setiap anggota Projection, termasuk FG adopsi. Tambahkan acceptance criterion untuk salin dan edit BOM FG adopsi.
- id: F4
  severity: low
  rule: -
  path: docs/modules/prodev/README.md:103
  evidence: Klaim keunikan `name_key` hanya menunjuk `schema.prisma` tanpa nomor baris. Klaim CHAMPION memiliki lima baris tidak mencantumkan sumber data, sehingga klaim Codebase findings tidak dapat ditelusuri.
  fix: Tambahkan path dan nomor baris untuk constraint, serta sumber yang dapat ditelusuri untuk contoh data CHAMPION.

Coverage:
- Idempotency: not found — diperiksa S11 dan AB9; perubahan tidak mem-posting stok, uang, atau dokumen. Create tetap dilindungi constraint unik.
- Race conditions: found F1 — BR24 menyebut pre-check meski E03 mensyaratkan constraint dan pemetaan P2002. BR19, AB16, AB18, serta urutan lock Projection → ForecastGroup → FG → RM → Work Order diperiksa.
- N+1: not found — BR23 merencanakan pembacaan slug batch; penulisan anggota, BOM, dan sales dirancang batch.
- A01 Access control / API1 / API5 / API7: not found — endpoint baru memakai `prodev:manage`; tidak ada scope tenant atau URL yang diambil server. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — body limit Projection disebut; perubahan CORS, header keamanan, dan rute debug tidak dirancang.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi atau kredensial.
- A05 Injection: not found — tidak ada SQL mentah baru, sort dari input, atau teks pengguna pada log.
- A06 Insecure design / API6: found F3 — wireframe belum mencakup BOM anggota adopsi yang diwajibkan BR15.
- A07 Authentication / API2: n/a — alur autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — BR27 menetapkan enqueue sesudah commit, pencatatan error, dan resync-all; risiko outbox tetap merupakan gap J02 yang tercatat.
- A09 Logging and alerting: not found — BR27 menetapkan log error dengan ID FG; tidak ada mekanisme alert baru yang dirancang.
- A10 Exceptional conditions: found F1 — pemetaan race P2002 disebut, tetapi pre-check baca bertentangan dengan E03.
- API3 Object properties: found F2 — cakupan atribut yang disalin belum selaras dengan keputusan pengguna.
- API4 Resource consumption: not found — diperiksa batas 20 anggota, 100 baris referensi, 200 item BOM, dan body limit Projection.
- API9 Inventory: not found — perubahan hanya menambah alur internal aplikasi, bukan rute publik atau integrasi.
- API10 Third-party APIs: n/a — tidak ada perubahan konsumsi API pihak ketiga.

Coverage tambahan: AGENTS.md, CLAUDE.md, `docs/product-context.md`, diff utama dan diff perbaikan ronde 4, seluruh lima dokumen Prodev, serta catatan review ronde 1–4. Saya memeriksa kode opsi, Projection, FG builder, grouping, soft delete, antrean sheet, model Prisma, schema Prodev, modal step 1/2, katalog backend/frontend, dan `docs/DESIGN.md`. Perbaikan yang diterima pada ronde sebelumnya menutup temuannya.

Limitations: Saya tidak memverifikasi data produksi, sehingga contoh CHAMPION dan gejala produksi tidak dapat dikonfirmasi. Saya tidak menjalankan Git, tes, atau gate sesuai instruksi; implementasi perubahan belum direview.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted | E03 (`rules/architecture.md:180-187`): no read before the write. BR24 now: the request schema refuses equal codes in one body; the `finish_goods.code` unique index decides a taken code; on P2002 the service reads which request codes exist and names those rows (a read after the failure, not a check-then-act). |
| F2 (medium) | accepted | The user chose "copy from the reference, gender in step 1". BR23 now copies `description` and every forecast param (`reference_distribution_percentage` included, `schema.prisma` `FinishGoodForecastParam`), not group and role. The r4 ASSUMPTION on `description` is removed. AC22 checks it. |
| F3 (medium) | accepted | BR15 covers every member. `ui.md` step 3 now has a tab per member, adopted FG included; new AC32. |
| F4 (low) | accepted | `name_key` cites `apps/api/prisma/schema.prisma:551`; the CHAMPION example cites the user's production screenshot of 2026-11-06. |

The cap is reached with accepted fixes, so a scope-limited verification round r6 runs on the fix diff (`review-loop.md` step 7).
