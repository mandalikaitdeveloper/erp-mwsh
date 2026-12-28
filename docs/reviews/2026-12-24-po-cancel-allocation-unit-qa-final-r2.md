# QA final review r2 — PO cancel allocation unit (D9, T30)

- Reviewed commit: cb922a5dbf (delta 0024dc1140..cb922a5dbf)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (2 medium, 2 low)
- Round: 2
- Review checkout: detached scratch checkout at cb922a5dbf; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] BB23 menandai satu klaim tanpa assertion yang memadai, dan ringkasan QA masih menghitung WB26 sebagai lulus penuh. Delta `cb922a5dbf` juga dapat menampilkan satuan yang keliru pada pratinjau “Kirim Ulang” setelah amend.

Findings:

- id: QA2-F1
  severity: medium
  rule: L379
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:85
  evidence: BB23 menandai PASS untuk “no input” pada baris dengan Open 0. `cancel-dialog.test.tsx:518–520` memeriksa teks Open, checkbox, dan field “Manual”. Tes tetap lulus jika field “Jumlah dibatalkan” masih muncul. Field tersebut didefinisikan di `cancel-dialog-line.tsx:157–166`.
  fix: Periksa bahwa baris tersebut tidak merender input apa pun, atau batasi klaim BB23 pada kontrol yang diperiksa.

- id: QA2-F2
  severity: medium
  rule: docs/qa/README.md:64
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:148
  evidence: WB26 pada baris 143 mencatat bahwa pesan form tab lama dan ketiadaan PATCH belum terbukti. Baris 148 tetap menghitung 29 PASS, baris 202 mencentang semua kasus lulus, dan baris 6 memberi hasil keseluruhan PASS. `cancel-stale-tab-error.test.ts:33–42` hanya menjalankan parser.
  fix: Selaraskan jumlah PASS, hasil QA, dan checklist dengan status WB26 yang belum terbukti penuh. Pertahankan hasil API dan parser yang sudah terbukti.

- id: QA2-F3
  severity: low
  rule: DS-M07, AC23
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:247
  evidence: Jika PATCH `2 ROLL` versi 3 gagal mencapai server lalu amend mengganti satuan ke PCS, “Periksa Data” mengadopsi versi 4. Pratinjau mengambil satuan dari versi 4 dan menampilkan `2 PCS`. “Kirim Ulang” masih mengirim payload versi 3. Amend mengizinkan perubahan satuan sebelum ada pembatalan pada `amend.service.ts:261–293`, dan pemeriksaan versi menolak pengiriman ulang dengan 409 pada `po.service.ts:1620–1623`.
  fix: Ambil satuan dari snapshot baris saat payload awal dibuat. Tambahkan kasus reload dengan versi dan satuan yang berubah.

- id: QA2-F4
  severity: low
  rule: L508
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:130
  evidence: WB13 mencantumkan pembandingan fixture C11 dan C13, tetapi menyebut judul tes sebagai “the test of each case”. Judulnya dibentuk dari ID kasus dan langkah pada `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts:363`.
  fix: Cantumkan judul lengkap tes C11 dan C13 di WB13.

Round 1 status:  
QA1-F1: fixed — `cancel-dialog.test.tsx:506–522` memeriksa dua baris terkirim, kuantitas tersimpan masing-masing, dan ringkasan baris dengan Open 0.  
QA1-F2: fixed — `rbac.test.tsx:228–234` membuka menu dengan `localOrder` saja dan menemukan “Batalkan Sisa”.  
QA1-F3: fixed — `cancel-dialog.test.tsx:292–296` memeriksa pesan, `aria-checked="false"`, dan ketiadaan request.  
QA1-F4: fixed — `po.cancel-allocation-unit.test.ts:341–359` membuktikan 404 dan 422 dengan versi terkini. Baris 491–500 membuktikan 403 sebelum validasi body.  
QA1-F5: partly fixed — Parser diuji dan WB26 mencatat batas buktinya. Ringkasan QA masih menghitung WB26 sebagai PASS penuh.  
QA1-F6: partly fixed — Tes C2 memeriksa `2 ROLL` pada reload dengan versi yang sama. Reload setelah amend dapat menampilkan satuan yang berbeda dari payload tersimpan.  
QA1-F7: fixed — Pesan utama Postman C11 pada baris 18089 memakai `pcdlg-line-11 masih`, sesuai fixture baris 10692.  
QA1-F8: partly fixed — WB12 mencantumkan judul tes replay. WB13 mencantumkan assertion fixture, tetapi belum mengutip judul lengkap kedua tes.  
QA1-F9: fixed — BB27 dan BB28 menyebut kolom alokasi serta reservasi yang tetap. Golden G17 dan G18 memeriksa `manual_qty` sebesar 0,01 dan 0,02.  
QA1-F10: fixed — Laporan QA baris 14–15 mencatat penyimpangan metode dan menandai 18 kasus UI sebagai menunggu izin browser.  
QA1-F11: fixed — Ledger ARC pada baris 633 menamai `3846455a96` dan mempertahankan catatan waktu pencatatan.

Coverage: Delta putaran 2, seluruh 11 disposisi putaran 1, assertion yang dirujuk oleh baris BB dan WB yang berubah, alur resend, contoh Postman C11, serta perubahan ledger dan catatan keamanan.

Limitations: Identitas commit mengikuti delta yang diberikan. Review dilakukan secara statis tanpa Git, tes, gate, atau browser. Pesan form dan ketiadaan PATCH pada tab lama masih belum terbukti.

## Dispositions (orchestrator, QA)

- QA2-F1 (medium): accepted. BB23 now claims only the controls the test asserts; the field "Jumlah dibatalkan" of line B is named as not asserted. Fixed in `528f341f9c`.
- QA2-F2 (medium): accepted. WB26 is PARTIAL; the counts are 28 PASS and 1 PARTIAL; the result line and the sign-off checkbox follow it. Fixed in `528f341f9c`.
- QA2-F4 (low): accepted. WB13 names the full titles of the C11 and C13 tests. Fixed in `528f341f9c`.
- QA2-F3 (low): accepted. The resend list takes the unit from the line snapshot of the stored payload; fix dispatch with a test of a reload whose version and unit changed.
