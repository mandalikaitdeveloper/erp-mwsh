# Code review r3 — stock condition, track BE

- Reviewed commit: `ffaf74fd`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] r2 F1 tertutup; upload identik memeriksa replay kembali ketika batas lampiran tercapai. Ada satu temuan baru: import RM menolak header yang diwajibkan spec.

Findings:

- id: F1
  severity: medium
  path: apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts:40
  evidence: Spec §7.1 baris 158 mewajibkan CODE,LOCATION,CONDITION,QTY untuk RM dan FG. IMPORT_FORMAT memakai RM_STOCK_IMPORT_HEADERS.barcode, yang bernilai BARCODE. Input `CODE,LOCATION,CONDITION,QTY` dengan satu baris valid menghasilkan 400 dengan pesan `Kolom tidak ditemukan: BARCODE`. Test preview dan worker RM memakai BARCODE, sehingga tidak mendeteksi ketidaksesuaian ini. Plan S05 Langkah 2 juga menetapkan format CODE.
  fix: Selaraskan header RM pada shared contract, parser, contoh file, dan test menjadi CODE. Pertahankan pemetaan internal ke barcode RM. Tambahkan regresi preview → worker menggunakan CSV literal sesuai spec.

Coverage: Memeriksa instruksi repository, spec penuh, kontrak §2–§6 dan §12, plan termasuk S07/S08/S08R serta Amendment A1. Membuka seluruh file dalam diff BE, termasuk perubahan test dan security evidence. Memeriksa ledger, attachment, reader RM/FG/outlet, forecast/materials, adjustment, import, reject/reversal, Warehouse, PO, receipt, dan adapter term-document. Memeriksa Prisma, migration S01 dari cdbb4d5a, migration index, bridge ledger BE 1–52, laporan builder, dan disposisi r1/r2. Pemeriksaan mencakup ST-01–ST-13 dan ST-15 bagian BE, transaksi, urutan lock, idempotency, SQL, serta permission non-system. Bridge BE telah diganti.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Hasil runtime builder bukan verifikasi independen. Data produksi dan komposisi saldo lama tidak tersedia. Track FE, ST-14, dan bagian UI ST-12 tidak direview.
```

## Disposition (coordinator)

- F1 (medium) — Rejected; documentation corrected instead. Baseline `main:packages/shared/src/inventory/rm/stock/import/import.schema.ts` defines the RM identity header as `BARCODE`; FG uses `CODE`. The user decision for spec review r1 was to add a CONDITION column, not to rename the RM identity header. The spec §7.1 sentence "RM dan FG memakai kolom CODE, LOCATION, CONDITION, QTY" was a coordinator wording error. Spec §7 and §7.1 and plan S05/S08 now state RM `BARCODE, LOCATION, CONDITION, QTY` and FG `CODE, LOCATION, CONDITION, QTY`. The implementation and the FE upload text (`3a6925e7`) already match this.
