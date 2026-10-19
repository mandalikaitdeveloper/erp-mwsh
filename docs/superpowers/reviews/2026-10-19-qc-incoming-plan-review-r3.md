# Plan review r3 — QC incoming

- Reviewed commit: `1fee3e96`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Disposition: F5 closed. F6 accepted and fixed in Amendment R1 item 9.

```text
Verdict: REVISE
Ringkasan: [Certain] F5 tentang backdate count sudah tertutup. Namun, skenario penggantinya pada Q06 bertentangan dengan guard transaksi turunan sehingga belum dapat membuktikan rollback dari ledger.

Findings:
- id: F6
  severity: medium
  path: docs/superpowers/plans/2026-10-16-qc-incoming-plan.md:320
  evidence: Skenario (b) meminta Goods Issue mengurangi HOLD, lalu count ditolak dengan STOCK_INSUFFICIENT dari ledger. Spec:448 mewajibkan hitung selesai sebelum Goods Issue. Spec:215 dan plan:328 mewajibkan penyelesaian transaksi turunan sebelum koreksi. Jadi, count awal sebelum issue tidak sah; koreksi sesudah issue harus ditolak oleh guard dependensi. Assertion plan:333 tidak membuktikan rollback ledger melalui alur tersebut.
  fix: Pisahkan test penolakan dependensi dari test rollback ledger. Tetapkan fixture tanpa transaksi turunan aktif yang lolos guard lot tetapi gagal guard ledger. Jelaskan saldo fixture dan assertion rollback PO, lot, movement, correction, serta audit. Pertahankan test propagasi receive dan baseline ledger PR #145.

Coverage: Commit 1fee3e96 dan diff 0cb9781c..1fee3e96; dokumen wajib; approval, spec penuh QC-01–QC-25, kontrak penuh, serta plan Q00–Q18 termasuk Amendment R1. Diperiksa pula kedua SOP, testing policy, DESIGN.md, orchestrated-pipeline beserta references, review r1/r2, dan Amendment A1 serta ledger pipeline stok. Baseline diperiksa pada Prisma Purchase/Role, stock-ledger dan test periode, receipt, derivasi status PO, discrepancy, reader forecast, permission scopes, delegasi Role, setup/preload, document-file, warehouse, package scripts, hook, dan Turbo. Anotasi REQUIRED SKILL, dependency, ownership, checkpoint review, serta matriks acceptance diperiksa.

Limitations: Tidak menjalankan test, gate, migration, atau browser verification sesuai instruksi. CodeGraph tidak memiliki indeks; pemeriksaan memakai source langsung. Review plan ini tidak membuktikan perilaku runtime implementasi mendatang.```
