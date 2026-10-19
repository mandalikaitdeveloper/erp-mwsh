# Plan review r2 — QC incoming

- Reviewed commit: `0cb9781c`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Disposition: F1–F4 closed. F5 accepted and fixed in Amendment R1 item 8.

```text
Verdict: REVISE
Ringkasan: [Certain] R1 menutup F1, F2, dan F4. F3 mendapat skenario rollback tambahan, tetapi satu skenario baru bertentangan dengan tanggal posting pada kontrak.

Findings:
- id: F5
  severity: medium
  path: docs/superpowers/plans/2026-10-16-qc-incoming-plan.md:319
  evidence: Q06 meminta “count negatif pada bulan lalu”. Kontrak docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:219 menetapkan tanggal count dari server pada hari posting. Contoh: server Oktober, snapshot September cukup, snapshot Oktober tidak cukup. Count yang mengikuti kontrak mendebit Oktober, sehingga penolakannya tidak membuktikan guard snapshot berikutnya. Backdate count ke September justru melanggar kontrak.
  fix: Tetapkan fixture dan waktu server secara eksplisit tanpa mengizinkan backdate count. Gunakan operasi bertanggal yang didukung untuk menguji propagasi snapshot. Pastikan assertion membuktikan STOCK_INSUFFICIENT dari ledger dan rollback seluruh perubahan.

Coverage: Dokumen wajib, prompt review, kedua SOP, testing policy, DESIGN.md, approval spec, spec penuh QC-01–QC-25, kontrak, dan plan Q00–Q18 termasuk Amendment R1. Diff 8e84ad2e..0cb9781c, review r1, serta orchestrated-pipeline dan seluruh references diperiksa. Baseline diperiksa pada model Prisma, stock-ledger, receipt, derivasi coverage PO, reader forecast, permission scopes, Role, setup/preload, document-file, warehouse, package scripts, hook, dan Turbo. Pelajaran Amendment A1 serta ledger pipeline stok juga diperiksa.

Limitations: Tidak menjalankan test, gate, migration, atau browser verification sesuai instruksi. CodeGraph tidak memiliki indeks; pemeriksaan memakai source langsung. Review ini tidak membuktikan perilaku runtime implementasi mendatang.```
