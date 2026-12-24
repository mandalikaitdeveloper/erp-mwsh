# CODE review r3 — PO cancel allocation unit (D9), track fe

- Reviewed commit: 084c8bcc69 (delta 8680b0b26b..084c8bcc69, apps only, branch bugfix/po-cancel-allocation-unit-fe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice (the whole delta), delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_e99b5f4fd5ff
- Verdict: APPROVED (0 high, 0 medium, 2 low). Round 2: 5 of 5 fixed
- Round: 3
- Review checkout: detached scratch checkout at 084c8bcc69; `git status --short` empty before and after

## Slice R3

Verdict: APPROVED
Summary: [Certain] Lima temuan ronde 2 sudah diperbaiki pada `084c8bcc69`. Dua temuan rendah tersisa pada pesan kegagalan GET dan sinkronisasi tes pemulihan.

Findings:

- id: R3-F1  
  severity: low  
  rule: FU04  
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:49  
  evidence: Jika GET latar mendapat 500 saat dialog terbuka sebelum pengguna mengirim pembatalan, `keepCancelDialog` menyembunyikan pesan “Gagal memuat PO.” Dialog hanya menawarkan pemulihan saat `isStale` atau `uncertain` aktif (`cancel-dialog.tsx:201`). Dalam skenario ini kedua status masih nonaktif, jadi pengguna tetap melihat angka dari cache tanpa pesan kegagalan.  
  fix: Pertahankan dialog dan tampilkan pesan gagal muat beserta aksi coba lagi saat dialog belum menampilkan pesan pemulihan sendiri.

- id: R3-F2  
  severity: low  
  rule: FQ02  
  path: apps/web/src/test/purchase/po/components/po-detail-page.test.tsx:481  
  evidence: Tes menunggu pesan konflik, lalu langsung menekan “Muat Ulang Data” pada baris 485. Pesan muncul saat GET pertama masih berjalan, ketika tombol masih nonaktif (`po-conflict-notice.tsx:25`). Tes belum memastikan halaman mempertahankan dialog setelah query masuk ke status error.  
  fix: Tunggu query detail masuk ke status error dan tombol aktif. Lalu periksa bahwa dialog dan baris yang dikirim tetap tampil sebelum menekan tombol.

Round 1 status:

- F1-R2-F1 — fixed. `cancel-dialog-line.tsx:43` memvalidasi nilai kolom sebelum melewati batas WO untuk pembatalan seluruh sisa. Tes pada `cancel-dialog.test.tsx:300` memeriksa 2 ROLL dengan batas WO 1 ROLL dan payload split kosong.
- F1-R2-F2 — fixed. `cancel-dialog-line.tsx:65` menampilkan semua alokasi dari detail terbaru. Tes pada `cancel-dialog.test.tsx:500` memeriksa hasil 0 KG dan sisa 2 unit.
- F1-R2-F3 — fixed. `cancel-dialog.schema.ts:20` menolak kuantitas negatif dengan pesan Indonesia. Checkbox memakai validasi yang sama pada `cancel-dialog-line.tsx:112`. Tes `−0,01` memeriksa bahwa checkbox tetap kosong dan request tertahan.
- F2-R2-F1 — fixed. `po-detail-page.tsx:48` mempertahankan dialog saat GET gagal sementara dan tetap menangani 401, 403, serta 404. Tes halaman mencakup pengiriman pertama, pengiriman ulang, dan penolakan akses 403.
- F2-R2-F2 — fixed. `use.po-command.ts:87` menandai cache daftar PO, Kandidat WO, dan Forecast RM usang sebelum GET detail. Tes pada `use.po-command.test.tsx:354` mencakup GET yang gagal.

Coverage: Seluruh delta ronde 3 untuk F1 dan F2 serta lima disposisi ronde 2. Pemeriksaan mencakup validasi kuantitas, penjumlahan sen, batas parsial dan seluruh sisa, payload `LINE`, jalur 422, ringkasan muat ulang, pemulihan 409, penolakan akses, dan invalidasi cache.

Limitations: Review statis atas delta yang disediakan. Git, tes, gate, dan browser tidak dijalankan. Tidak ada file yang diubah.

## Dispositions (orchestrator, ARC)

APPROVED (no high, no medium). Both lows are accepted and fixed on this branch (no deferred follow-ups). A one-slice delta round then covers the head code.

- R3-F1 (low): accepted. While the dialog is open and shows no recovery message of its own, a failed background GET shows "Gagal memuat PO." with a retry action, and the dialog stays.
- R3-F2 (low): accepted. Wait for the detail query to reach the error state and the button to be enabled; assert the dialog and the submitted rows stay; then press "Muat Ulang Data".
