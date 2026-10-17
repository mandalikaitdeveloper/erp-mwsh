# Code review r2 — stock condition, track FE

- Reviewed commit: `3a6925e7` (branch `feature/qc-incoming-po-fe`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Commit 3a6925e7 belum menutup seluruh temuan r1. F2–F5 dan F8–F10 tertutup secara statis; F6–F7 belum tertutup, dan integrasi histori menambah masalah permission serta aksi pembalikan.

Findings:

- id: F6
  severity: medium
  path: apps/web/src/features/warehouse/components/warehouse-form-dialog.tsx:162
  evidence: Selector PERAN STOK sudah memakai Button, tetapi selector TIPE GUDANG masih memakai `<button>` mentah. DS-N01–N02 melarangnya. Bagian Known Deviations mewajibkan perbaikan ketika file disentuh.
  fix: Ganti tombol selector TIPE GUDANG dengan Button. Pertahankan aria-pressed dan dukungan keyboard.

- id: F7
  severity: medium
  path: apps/web/src/test/inventory/stock-condition/stock-contract.test.ts:151
  evidence: Pengganti test r1 hanya memanggil safeParse pada schema shared. Test tidak memasukkan teks melalui InputForm atau memeriksa payload service. Masalah nyata masih ada pada adjust-dialog.tsx RM:99: input number tidak memiliki step desimal. Form/main.tsx juga tidak memasang noValidate. Input RM 10.55 dapat diblokir validasi browser sebelum submit, walaupun schema menerimanya.
  fix: Izinkan input desimal RM dan gunakan validasi form proyek. Uji boundary produksi hingga payload service, termasuk RM 10.55 dan penolakan pecahan FG.

- id: F11
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/components/index.tsx:93
  evidence: Tombol Riwayat Reject memakai stockConditionRead. Kontrak §6 mewajibkan fgStockRead dan fgStockReject untuk endpoint yang dipanggil. User non-system dengan kedua permission endpoint tersebut, tanpa stockConditionRead, kehilangan akses histori. Sebaliknya, user dengan fgStockRead dan stockConditionRead saja melihat tombol yang menghasilkan 403. Route BE pada worktree utama mengonfirmasi kedua permission endpoint tersebut.
  fix: Gunakan Can allOf dengan fgStockRead dan fgStockReject. Tambahkan pengujian kedua kombinasi permission non-system tersebut.

- id: F12
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-detail.tsx:89
  evidence: isReversable hanya memeriksa status POSTED dan reversed_by. Dokumen pembalik memiliki operation REVERSAL, status POSTED, dan reversed_by null. Histori baru memungkinkan pengguna membuka dokumen tersebut, lalu menampilkan tombol Balik Dokumen. Service BE menolak skenario ini dengan STOCK_DOCUMENT_STATE_INVALID: “Dokumen pembalik tidak dapat dibalik lagi”.
  fix: Batasi aksi pembalikan pada operation RECLASSIFY tanpa reversal_of. Uji bahwa detail dokumen REVERSAL tidak menawarkan pembalikan.

Coverage: Seluruh 45 file dalam diff dibuka, termasuk sembilan file test dan evidence security. Spec penuh, Amendment A1, S07/S08/S08R, kontrak §2/§3/§5/§6/§12/§13, ledger FE 53–56, laporan builder, dan perbaikan r1 diperiksa. F1 kini memiliki jalur histori/detail, dengan masalah permission pada F11. Bridge FE sudah diganti. Pemeriksaan statis mencakup ST-12, ST-14, bagian FE ST-15, schema shared, transport, invalidasi cache, type safety, native UI, dan otorisasi.

Limitations: Tidak ada test atau gate yang dijalankan. Browser, responsive, keyboard, dan permission runtime belum diverifikasi; builder menundanya ke S09. Pemeriksaan BE terbatas pada route permission dan guard pembalikan di worktree utama. Hasil test builder tidak diverifikasi ulang.
```

## Disposition (coordinator)

All four findings were verified and accepted:
- F6: `warehouse-form-dialog.tsx` still renders a raw `<button>` for the warehouse type selector.
- F7: the RM adjust qty uses `InputForm type="number"` without a decimal step, so browser validation can block 10.55; the replacement test parses the shared schema only.
- F11: the reject history entry is gated by `stockConditionRead`; contract §6 needs fg-stock read and reject.
- F12: `isReversable` checks status and `reversed_by` only, so a REVERSAL document offers the reverse action that the server rejects.
