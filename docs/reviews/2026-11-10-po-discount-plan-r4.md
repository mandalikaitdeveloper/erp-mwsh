# Review: po-discount — PLAN r4

- Reviewed commit: `c4079dd56376f15c02695771b1278c733fd18ef5`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/plans/2026-11-10-po-discount-deduction.md` + `docs/modules/purchase/po-discount/`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Plan mencakup alur utama dan menutup temuan PLAN r1–r3. T1 belum merencanakan perlindungan database untuk BR2.

Findings:
- id: F1
  severity: medium
  rule: D13 / BR2
  path: docs/plans/2026-11-10-po-discount-deduction.md:28
  evidence: BR2 mewajibkan jumlah diskon positif di database (`docs/modules/purchase/po-discount/README.md:109`), tetapi T1 hanya merencanakan CHECK untuk pasangan treatment dan `billed_by`, serta trigger batas jumlah diskon (`docs/modules/purchase/po-discount/data.md:10-13`). Kolom `amount` dan `amount_idr` tidak punya CHECK di model Prisma (`apps/api/prisma/schema.prisma:1503-1504`). Akibatnya, penulisan langsung ke database dapat menyimpan diskon nol atau negatif; aturan jumlah saat ini tidak mencegahnya.
  fix: Tambahkan CHECK untuk jumlah diskon positif pada migration 2 dan verifikasi dengan uji migrasi yang mencoba menulis jumlah nol atau negatif langsung ke database.

- id: F2
  severity: low
  rule: feature-plan — Files
  path: docs/plans/2026-11-10-po-discount-deduction.md:28
  evidence: Kolom Files meminta path yang tepat, tetapi T1 mencantumkan `charge-category.schema.test.ts` dan `po.schema.test.ts` tanpa direktori induk.
  fix: Cantumkan path lengkap untuk setiap file dalam kolom Files.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; empat dokumen modul dan seluruh plan; review PLAN r1–r3 serta disposisinya; katalog aturan backend/frontend, `docs/DESIGN.md`, dan testing policy; kode kalkulasi, pemetaan, writer dan lifecycle PO, amend, charge category, seed, shared schema, serta helper dan komponen UI yang dirujuk task.  
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. File tes dan migration yang direncanakan masih baru, sehingga implementasi dan perilaku runtime belum dapat diperiksa.

## Dispositions

- F1: accepted, with one change to the proposed rule. A `PERCENT` discount can round to 0.00
  (`packages/shared/src/purchase/po/po.schema.ts:26` allows 0.01 %), and README BR6 can cap an IDR
  amount to 0. A `CHECK amount > 0` would refuse a valid row. The `CHECK` is `amount >= 0` and
  `amount_idr >= 0` on discount rows (`data.md`). README BR2 now states the wire rule and the stored
  rule apart. This makes an approved rule exact (L022): the user is told in the session report of
  2026-11-11 and approves it with the plan.
- F2: accepted. Every file in the Files column of T1 and of T7–T12 has its full path.
