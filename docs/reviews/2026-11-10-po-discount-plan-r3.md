# Review: po-discount — PLAN r3

- Reviewed commit: `8f2f9900da13ea4cfa287bcefc1d259b167ebc2e`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/plans/2026-11-10-po-discount-deduction.md` + `docs/modules/purchase/po-discount/`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Urutan contract-first dan ownership track jelas. T6 belum secara eksplisit memverifikasi BR9 pada remainder cancel, dan beberapa nilai `Layer` tidak mengikuti daftar yang diwajibkan plan skill.

Findings:
- id: F1
  severity: medium
  rule: feature-plan — checklist L007
  path: docs/plans/2026-11-10-po-discount-deduction.md:31
  evidence: Verifikasi T6 menyebut AC20, AC21, AC27, AC28, dan AB6, tetapi tidak menyebut BR9. AC20–AC21 menguji nilai diskon saat remainder cancel, bukan kasus snapshot `LANDED_COST` tetap dipakai setelah master berubah menjadi `DISCOUNT`. Kode remainder cancel membaca dan menulis ulang charge rows tersimpan (`apps/api/src/modules/application/purchase/po/po.service.ts:1772-1786`); BR9 mewajibkan snapshot tersebut tetap dipakai (`docs/modules/purchase/po-discount/README.md:117`).
  fix: Tambahkan ke verifikasi T6 skenario remainder cancel tanpa `charges` saat snapshot lama `LANDED_COST` dan master `DISCOUNT`; tegaskan snapshot dan total tetap mengikuti BR9.

- id: F2
  severity: low
  rule: feature-plan — kolom `Layer`
  path: docs/plans/2026-11-10-po-discount-deduction.md:29
  evidence: T4–T8 menggunakan `service`, sedangkan daftar layer yang diizinkan hanya `migration`, `shared contract`, `module scaffold`, `endpoint`, `auth`, `jobs`, `api-client`, `route`, `form`, `ui`, `tests`, dan `docs` (`.agents/skills/feature-plan/SKILL.md:57`).
  fix: Ganti `service` dengan layer dari dev-flow map yang sesuai, misalnya `endpoint` untuk task service PO dan kategori charge.

- id: F3
  severity: low
  rule: PLAN coverage
  path: docs/plans/2026-11-10-po-discount-deduction.md:30
  evidence: README AB4 mensyaratkan 403 dan PO tidak berubah (`docs/modules/purchase/po-discount/README.md:166`). Verifikasi T5 menyebut AB2 dan AB3, tetapi tidak menyebut AB4 atau tes otorisasi yang membuktikannya.
  fix: Sebut AB4 secara eksplisit pada verifikasi T5, atau rujuk tes route dan perintah yang memverifikasi 403 serta PO tetap tidak berubah.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; seluruh modul README, data, API, dan UI; plan penuh; review PLAN r1–r2; `feature-plan`, `orchestrator`, prompt review, katalog backend/frontend, `docs/DESIGN.md` terkait UI, dan testing policy. Saya memeriksa jalur kalkulasi, writer, amend, approval, remainder cancel, kategori charge, seed, kontrak shared, mapper, serta helper dan komponen frontend terkait.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Sebagian file tes yang direncanakan masih baru, sehingga isi implementasi dan hasil runtime belum dapat diperiksa.

## Dispositions

- F1: accepted. Checked `apps/api/src/modules/application/purchase/po/po.service.ts:1772-1786`:
  remainder cancel recomputes from the stored rows. T6 Verification adds the BR9 case.
- F2: accepted. `.agents/skills/feature-plan/SKILL.md:57` lists no `service` layer. T4–T8 use
  `endpoint`.
- F3: accepted. T5 Verification names AB4 with a 403 case for draft replace and financials.
