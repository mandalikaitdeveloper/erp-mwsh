# Review: po-discount — DESIGN r4

- Reviewed commit: `499c129c1951dcc3b4ec2d1a5e0a74399d24fcc0`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/modules/purchase/po-discount/`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Temuan r1–r3 yang dicatat sudah ditutup. Namun, rollout masih mengecilkan dampak enum baru pada tab lama, dan satu asumsi bisnis belum disetujui.

Findings:
- id: F1
  severity: medium
  rule: H06
  path: docs/modules/purchase/po-discount/README.md:178
  evidence: Dokumen menyebut tab lama hanya gagal saat membaca PO dengan baris diskon. Setelah Accounting mengubah kategori, picker PO pada bundle lama membaca kategori itu lalu mengakses `CHARGE_TREATMENT_LABELS[item.treatment].label`; map lama tidak memiliki `DISCOUNT`, sehingga akses tersebut gagal (`apps/web/src/features/master/charge-category/use.charge-category-picker.ts:29-32`, `charge-category.labels.ts:3-8`). Rollout mengubah kategori sebelum meminta pengguna memuat ulang tab (`README.md:193-199`).
  fix: Dokumentasikan bahwa tab lama dapat gagal pada layar master dan editor PO setelah kategori diubah. Minta pengguna memuat ulang sebelum langkah perubahan kategori, atau tetapkan urutan rollout yang mencegah tab lama memakai respons baru.

- id: F2
  severity: low
  rule: -
  path: docs/modules/purchase/po-discount/ui.md:43-44
  evidence: UI menyatakan “Harga pokok persediaan” sudah mencakup diskon, tetapi Codebase findings menyatakan tidak ada kode yang mengalokasikan landed cost ke item atau nilai stok (`README.md:65-66`). Istilah UI dapat dibaca sebagai perubahan valuasi stok.
  fix: Sebut nilai `landed_cost` sebagai ringkasan pada PO dan jelaskan bahwa perubahan ini tidak mengubah valuasi stok.

- id: F3
  severity: medium
  rule: -
  path: docs/modules/purchase/po-discount/README.md:209
  evidence: AC6 menetapkan diskon sebesar subtotal boleh menghasilkan net goods nol (`README.md:132`), tetapi keputusan itu masih ASSUMPTION milik user. Open questions menyatakan “blocks: nothing,” sehingga aturan bisnis tersebut dapat masuk implementasi tanpa persetujuan.
  fix: Catat keputusan user untuk menerima diskon sebesar subtotal, atau tandai BR3 dan AC6 terblokir sampai keputusan dibuat.

- id: F4
  severity: low
  rule: S10
  path: docs/modules/purchase/po-discount/README.md:164
  evidence: AB2 membolehkan field authority diabaikan atau ditolak. Itu dua hasil API berbeda, sehingga kriteria tes belum menetapkan perilaku tunggal.
  fix: Tetapkan bahwa field tersebut diabaikan atau ditolak, lalu nyatakan hasil itu dalam tes rute.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh README.md, data.md, api.md, ui.md; review DESIGN r1–r3 dan disposisinya; Codebase findings, BR/AC/abuse cases, tabel SOP decisions, rollout dan open questions; katalog backend/frontend, checklist auth/security/code review, docs/DESIGN.md, testing-policy, discovery §5; kalkulasi charge, schema shared, model Prisma, trigger, submit/approve/preview, amend, remainder cancel, picker master, preview web, detail, dan print.
Limitations: CodeGraph tidak memiliki indeks untuk repo ini, jadi saya membaca sumber langsung. Plan tidak termasuk tahap DESIGN. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1: accepted. Checked `apps/web/src/features/master/charge-category/use.charge-category-picker.ts:29-32`
  and `charge-category.labels.ts:3-8`: an old bundle reads a missing label. README H06 lists the
  three failing places; the Rollout puts the reload (step 2) before the category change (step 3).
- F2: accepted. `ui.md` calls the line a summary on the PO and states that stock valuation does
  not change.
- F3: accepted. The user decided both assumptions on 2026-11-11 (master screen; a discount equal
  to the subtotal is valid). README User decisions holds them; Open questions is empty.
- F4: accepted. README AB2 states one result per case: every writer drops a key inside a charge;
  the strict financials schema refuses an unknown top-level key with 422
  (`packages/shared/src/purchase/po/po.schema.ts:230-237`); the other writers drop it.
