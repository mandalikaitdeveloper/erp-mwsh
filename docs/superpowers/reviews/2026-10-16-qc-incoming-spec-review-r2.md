# Spec review r2 — QC incoming

- Reviewed commit: `26d00730`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] F1, F3, dan F4 ronde pertama sudah tertutup. Field alasan pada F2 sudah tersedia, tetapi dasar perhitungan toleransi untuk count masih ambigu.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:225
  evidence: Aturan count mengacu “aturan yang sama” dengan batas 110% sisa, tanpa menentukan apakah pembanding memakai actual_qty atau delta. Contoh: PO 100, penerimaan awal 90, lalu count menemukan 95. Membandingkan actual_qty 95 dengan 110% sisa 10 menolak koreksi; membandingkan delta 5 menerimanya. Baseline receipt.service.ts:382–395 membandingkan jumlah penerimaan baru dengan sisa sebelum posting, sehingga tidak langsung berlaku untuk actual_qty kumulatif.
  fix: Tetapkan rumus sisa dan jumlah pembanding khusus count. Jelaskan perlakuan penerimaan lot sebelumnya, alokasi aktif lain, dan sisa nol. Tambahkan contoh koreksi positif yang diterima dan ditolak.

Coverage: Commit 26d00730 dan diff f00cf4c2..26d00730 diperiksa. Spec QC, kontrak, spec pasangan, approval, serta temuan dan disposisi ronde pertama dibaca. Dokumen wajib, SOP backend/frontend, testing policy, DESIGN.md, dan tujuh checklist skill diterapkan sesuai tahap SPEC. Baseline diperiksa pada Prisma Warehouse/stock/PO/receipt, receipt service/route/shared schema, derivasi status dan coverage PO, warehouse service, pembacaan stok RM/FG/outlet, forecast, registry RBAC, dan middleware permission. Pemeriksaan mencakup count, decision, issue/pinjaman, approval, handover/reversal, tanggal posting, idempotency, attachment, print, migrasi, dan otorisasi.

Limitations: Implementasi QC target belum tersedia; runtime dan UI belum dapat diverifikasi. CodeGraph tidak memiliki index, sehingga pemeriksaan menggunakan sumber langsung. Plan tidak diperiksa karena di luar scope. Tidak ada file yang diubah. Test dan gate tidak dijalankan.```

## Disposition (coordinator, receiving-code-review)

- F1 — Accepted. Evidence verified: `receipt.service.ts:382-395` compares the new receipt quantity with the remainder after earlier receipts. Fix: contract §7 defines the count guard with the positive delta, the remainder formula (minus other active Incoming allocations and legacy missing), the zero-remainder rejection, and accepted/rejected examples. The reason is stored on `PurchaseReceiptQuantityCorrection`.
