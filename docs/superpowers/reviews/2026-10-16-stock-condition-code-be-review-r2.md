# Code review r2 — stock condition, track BE

- Reviewed commit: `b1082d17`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] F2 tertutup, dan test RM/FG mengunci keputusan pengguna untuk F1. F3 belum sepenuhnya tertutup: upload identik bersamaan masih dapat gagal pada batas lampiran.

Findings:

- id: F1
  severity: medium
  path: apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:389
  evidence: Pemeriksaan batas lampiran berjalan sebelum lock dan pemeriksaan ulang replay pada baris 398. Skenario: dokumen memiliki 29 lampiran; request A dan B identik sama-sama mendapat hasil replay kosong pada baris 385. A kemudian commit lampiran ke-30. B menjalankan baris 389 dan mendapat 400 DOCUMENT_LIMIT_REACHED, tanpa mencapai replay dalam transaksi. Ini menyisakan masalah idempotency r1 F3. Test concurrent upload memakai dokumen kosong sehingga tidak mencakup batas ini.
  fix: Hapus pemeriksaan jumlah di luar transaksi, atau periksa replay kembali sebelum mengembalikan DOCUMENT_LIMIT_REACHED. Pertahankan pemeriksaan jumlah dalam lock. Tambahkan test terkontrol dengan 29 lampiran dan urutan tersebut.

Coverage: Memeriksa instruksi repository, spec penuh, kontrak §2–§6 dan §12, serta plan termasuk S07/S08/S08R dan Amendment A1. Membuka seluruh file produksi dan perubahan test dalam diff BE: ledger/file helper, stok RM/FG/outlet, forecast/materials, import preview/worker/bulk, reject, dokumen kondisi, Warehouse, PO, receipt, dan adapter term-document. Memeriksa Prisma, migration S01 dari cdbb4d5a, migration index, test migration, bridge ledger 1–52, security evidence, dan empat laporan builder. Pemeriksaan mencakup ST-01–ST-13 dan ST-15 bagian BE, SQL, transaksi, urutan lock, carry-forward, idempotency, lampiran, serta permission non-system. Bridge BE telah diganti. Perbaikan adjust/reversal untuk F3 sesuai skenario r1.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Skenario race berasal dari penelusuran kode, bukan reproduksi runtime. Data produksi dan verifikasi komposisi saldo lama tidak tersedia. Track FE, ST-14, dan bagian UI ST-12 tidak direview. Laporan test builder bukan verifikasi independen.
```

## Disposition (coordinator)

- F1 (medium) — Accepted. Verified at `reject.service.ts:385-401`: the pre-lock `assertBelowAttachmentLimit` (line 389) can throw before the in-transaction replay check (line 398). Fix dispatched to the BE worker.
