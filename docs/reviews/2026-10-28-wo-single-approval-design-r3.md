# Design review r3 — wo-single-approval

Reviewed commit: 4c19c7c5 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Ada tiga temuan medium: race pada pemeriksaan alasan kuantitas, pilihan biaya/PPN yang bisa bertentangan, dan kontrak error bulk yang belum lengkap. Rujukan kode yang diperiksa cocok dengan commit `4c19c7c5`.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/purchase/wo-single-approval/flow.md:46-49,59-66
  evidence: Gate memeriksa kuantitas terbuka sebelum commitment checks mengunci alokasi. Contoh: PO lain melepas reservasi setelah gate membaca 80; PO ini berjumlah 80 tanpa alasan, lalu commitment check masih mengizinkan kuantitas itu dari WO 100. Aturan BR6 terlewati.
  fix: Jalankan gate setelah mengunci RM dan WO dalam urutan tetap. Hitung kuantitas terbuka dari snapshot reservasi yang sama dengan commitment check.
- id: F2
  severity: medium
  rule: D13
  path: docs/modules/purchase/wo-single-approval/flow.md:72-78; docs/modules/purchase/wo-single-approval/ui.md:29-30
  evidence: Pengguna dapat memilih `no_additional_charges=true`, lalu menambah charge. Gate menerima charge row, tetapi dokumen menyimpan pilihan “tanpa biaya tambahan” sekaligus charge. Pola sama berlaku untuk `vat_exempt` dan `INPUT_VAT`.
  fix: Tetapkan aturan server saat pilihan dan charge bertentangan: tolak perubahan atau kosongkan pilihan. Uji kedua kombinasi.
- id: F3
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:7-24; docs/modules/purchase/wo-single-approval/flow.md:104-113
  evidence: Flow menetapkan kode hasil per baris `NOT_FOUND`, `NOT_IN_SCOPE`, `RM_PERIOD_FINALIZED`, `STALE_RM_WORK_ORDER`, dan `NOT_DRAFT`. Kontrak API hanya mencantumkan sebagian kode dan status HTTP generik; konsumen tidak mendapat daftar `code` yang lengkap.
  fix: Definisikan enum kode hasil dan pemetaan tiap kondisi ke `code`, `message`, serta `status` baris. Tambahkan acceptance criteria untuk setiap hasil.
- id: F4
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/data.md:11,29; docs/modules/purchase/wo-single-approval/flow.md:48-50
  evidence: Data menyatakan `auto_published` menandai approval row dan dipakai timeline. Flow tidak memerintahkan pengisian flag itu; AC4 hanya memeriksa teks timeline.
  fix: Nyatakan kapan flag diset dan tambahkan kriteria penerimaan untuk nilainya serta tampilan timeline.
- id: F5
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/api.md:34-35; packages/shared/src/rbac/permissions.ts:125,135,145
  evidence: Dokumen menambah permission amend, tetapi deskripsi permission `order` yang dipertahankan masih menyebut amend. Admin dapat memahami bahwa key lama tetap memberi akses amend.
  fix: Ubah deskripsi permission `order` menjadi order dan cancel saja.
- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/flow.md:23-36; docs/App/purchase/business-flow.md:49-57
  evidence: Diagram status baru tidak menunjukkan `ORDERED → RECEIVED`, `RECEIVED → PARTIALLY_RECEIVED`, atau receipt/reversal berulang pada status parsial. Dokumen hanya menyatakan alur receipt tidak berubah.
  fix: Lengkapi transisi legacy atau tandai diagram sebagai ringkasan alur fitur, bukan state machine lengkap.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; disposition r1 dan r2; `docs/modules/purchase/README.md`; legacy business-flow §§2, 4, 5, 6; katalog aturan backend dan frontend; seluruh path Codebase findings yang diminta, termasuk schema, candidate route/service, approval service, PO service, amend route, shared PO schema, dan permission registry. HEAD cocok dengan commit target.  
Limitations: Tidak menjalankan test, gate, atau browser; tidak memeriksa implementasi perubahan di luar bukti kode yang dirujuk.

## Dispositions

- F1 accepted: the gate runs after `assertCommitmentPreconditions` (`po/po.service.ts:1122-1176`) and reads its locked WO rows and reserved map; race test AC15. No business rule changes.
- F2 accepted: new BR11 refuses a flag together with a conflicting charge (422); AC14. Implements the user decision of explicit choices; no rule change.
- F3 accepted: `api.md` lists the `code` enum with condition and message; AC13.
- F4 accepted: `auto_published` is set only by flag-off submit; AC4 checks the column and the timeline text "Terbit tanpa approval" (BR3 text aligned).
- F5 accepted: the plan changes the three `*Order` permission descriptions to "Order dan cancel …".
- F6 accepted: the state diagram is marked as a summary; the full receipt transitions stay in legacy §2.
