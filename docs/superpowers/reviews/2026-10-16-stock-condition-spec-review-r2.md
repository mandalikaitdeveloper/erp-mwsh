# Spec review r2 — inventory stock condition

- Reviewed commit: `26d00730`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Kedua fix ronde pertama menutup temuan awal. Namun, kontrak masih memiliki dua ambiguitas yang dapat menghasilkan validasi berbeda.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:34
  evidence: Aturan RM mengizinkan nol hanya pada hasil hitung, keputusan, sisa, atau response. Import tidak termasuk pengecualian tersebut. Spec stok:161 menetapkan QTY sebagai saldo absolut. Baseline packages/shared/src/inventory/rm/stock/import/import.schema.ts:22 menerima QTY nol. Akibatnya, import GOOD=0 dapat diterima sebagai saldo absolut atau ditolak oleh batas umum RM.
  fix: Pisahkan batas kuantitas transaksi dari saldo absolut import. Izinkan QTY nol secara eksplisit untuk import RM/FG dan tambahkan acceptance criterion.

- id: F2
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:225
  evidence: Count memakai aturan over-receipt yang sama, tetapi basis perbandingannya belum jelas. PO 100 menerima 60, kemudian count menghasilkan actual_qty=61. Membandingkan actual_qty dengan 110% sisa 40 menolak hasil tersebut. Membandingkan kenaikan 1 dengan sisa 40 menerimanya. Baseline receipt.service.ts:383 menghitung remainder setelah mengurangi penerimaan sebelumnya; guard berikutnya memeriksa kuantitas penerimaan tambahan.
  fix: Tetapkan rumus count secara eksplisit. Tentukan apakah guard membandingkan delta atau actual_qty dengan sisa yang mengecualikan penerimaan lot terkait. Sertakan contoh penerimaan parsial dan penuh.

Coverage: Commit 26d00730 dan diff f00cf4c2..26d00730; spec stok penuh; kontrak penuh; spec QC pasangan; approval dan disposisi ronde pertama. Pemeriksaan mencakup saldo, import, migration, carry-forward, concurrency, idempotency, koreksi, permission, attachment, serta UI. Baseline mencakup Prisma RMStock/FGStock/StockMovement/Warehouse, service stok RM/FG, import, stok outlet, forecast FG, Purchase PO/receipt, warehouse, dan registry RBAC. Dokumen wajib, SOP, testing-policy, DESIGN, serta tujuh checklist skill yang diminta telah diperiksa.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Plan tidak diperiksa karena bukan target ronde SPEC. Komposisi saldo produksi belum tersedia. Identitas model author tidak diketahui. CodeGraph tidak memiliki index; pemeriksaan memakai pembacaan langsung. Tidak ada file yang diubah.```

## Disposition (coordinator, receiving-code-review)

- F1 — Accepted. Evidence verified: `packages/shared/src/inventory/rm/stock/import/import.schema.ts:20-23` and the FG import schema accept `QTY >= 0`. Fix: contract §2 adds a QTY import row and allows zero; spec §7.1 states that zero sets the condition balance to zero; ST-15 covers it.
- F2 — Accepted. Evidence verified: `receipt.service.ts:382-395` compares the new receipt quantity with the remainder after earlier receipts. Fix: contract §7 defines the count guard with the positive delta, the remainder formula, the zero-remainder case, and three examples. Same fix closes QC spec review r2 F1.
