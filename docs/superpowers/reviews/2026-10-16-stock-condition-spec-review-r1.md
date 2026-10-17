# Spec review r1 — inventory stock condition

- Reviewed commit: `f00cf4c2`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Targets: spec kondisi stok dan kontrak target

```text
Verdict: REVISE
Ringkasan: [Certain] Ada dua requirement yang perlu diperjelas sebelum implementasi. Keduanya memengaruhi hasil saldo atau validasi keputusan kualitas.

Findings:

- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-16-inventory-stock-condition-design.md:147
  evidence: Spec meminta writer lama mempertahankan HOLD/REJECT, tetapi belum menentukan arti QTY import setelah kondisi ditambahkan. Baseline `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts` menetapkan saldo absolut melalui `const qtyAfter = row.qty`. Format import hanya memiliki CODE/LOCATION/QTY. Contoh GOOD 90, REJECT 10, import QTY 100 dapat menghasilkan fisik 110 jika QTY dianggap GOOD, atau 100 jika dianggap total fisik. Kontrak §3 mempertahankan arti field stok lama sebagai total fisik, tetapi tidak mengunci interpretasi input import.
  fix: Tetapkan arti QTY import dan perilaku file lama. Tentukan kondisi target, aturan konversi, serta penolakan input yang ambigu.

- id: F2
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:34
  evidence: Aturan RM membatasi nol pada “hasil hitung/sisa/response”. Namun, baris 203 meminta good_qty dan reject_qty pada keputusan kualitas. Baris 210 hanya melarang total keputusan nol. Input good_qty=100, reject_qty=0 memenuhi aturan total keputusan, tetapi melanggar batas umum RM. Hal serupa berlaku untuk keputusan seluruhnya REJECT.
  fix: Izinkan nol untuk masing-masing good_qty dan reject_qty. Wajibkan jumlah keduanya positif dan tidak melebihi HOLD yang tersedia.

Coverage: Commit f00cf4c2; spec stok penuh; kontrak penuh; spec QC pasangan untuk konsistensi; catatan approval. Pemeriksaan mencakup saldo, kondisi, migration, carry-forward, concurrency, idempotency, koreksi, permission, attachment, dan requirement UI. Baseline yang diperiksa mencakup Prisma RMStock/FGStock/StockMovement/Warehouse, service stok RM/FG, import FG, stok outlet, forecast FG, Purchase PO/receipt, warehouse, shared schema, serta registry RBAC. Aturan repository, SOP backend/frontend, testing-policy, DESIGN, dan tujuh checklist skill yang diminta turut diperiksa.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Plan tidak diperiksa karena bukan target ronde SPEC. Komposisi saldo produksi belum tersedia; kelayakan mapping historis ke GOOD belum dapat diverifikasi. Identitas model author tidak diketahui, sehingga perbedaan keluarga model reviewer tidak dapat dipastikan. Tidak ada file yang diubah.```

## Disposition (coordinator, receiving-code-review)

- F1 — Accepted. Evidence verified: `inventory/fg/stock/import/bulk/bulk.upsert.ts:101` sets `qtyAfter = row.qty` as an absolute balance. User decision (2026-10-16): add a CONDITION column. Fix: spec §7.1, the import-pipeline SOP row, and ST-15.
- F2 — Accepted. Contract line 34 conflicted with lines 203 and 210. Fix: contract §2 RM qty row and §7 decision items allow zero per field, with a positive sum not above free HOLD.
