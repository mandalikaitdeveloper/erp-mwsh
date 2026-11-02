# Design review r19 — wo-single-approval

Reviewed commit: 6a93e6df · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: **[Certain]** Field opsional pada PATCH financials belum punya aturan saat tidak dikirim; hasil edit biaya bisa ditafsirkan berbeda. Risiko self-publish tetap sesuai keputusan pengguna: migrasi memberi `publish` ke setiap Role pemegang `order`.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:30
  evidence: Field `no_additional_charges` dan `vat_exempt` opsional pada financials. Dokumen tidak menetapkan apakah field yang tidak dikirim mempertahankan nilai tersimpan atau menjadi `false`. BR11 menolak kombinasi flag dan charge, tetapi hasil PATCH untuk PO yang sudah memiliki flag belum pasti.
  fix: Tetapkan semantik field yang dihilangkan untuk financials dan amend. Tambahkan acceptance criteria untuk edit charge tanpa mengirim kedua field.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen modul; `docs/modules/purchase/README.md`; legacy `business-flow.md` §§2, 4, 5, 6; backend dan frontend rule catalogs; temuan serta disposisi review r1–r18; klaim Codebase findings pada path yang diminta, termasuk Prisma, RM Work Order helper, purchase candidates, approval/PO/amend services, shared PO schema, dan permission registry.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Implementasi perubahan dan topologi deployment tidak diverifikasi.

## Dispositions

- F1 accepted (H01): omitted flags are `false` on create and keep the stored value on replace, financials, and amend; BR11 is checked on the result (api.md, AC26).
