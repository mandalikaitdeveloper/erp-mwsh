# DESIGN review r2 — PO cancel allocation unit fix

- Reviewed SHA: c659acc10e (delta from 7a5685d4e3)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice D1

Verdict: REVISE
Summary: [Certain] Perhitungan RB1 cocok untuk tiga kasus r25 dan untuk close tanpa alokasi yang tertutup penuh. Runbook migrasi belum menjamin rollback dan percobaan ulang, beberapa AC belum mencapai aturan yang ditargetkan, dan kontrak belum mencakup semua pembaca serta respons yang terdampak.

Findings:
- id: D1-R2-F1
  severity: high
  rule: BR12, DA6, R29
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:126
  evidence: Desain mengandalkan transaksi otomatis Prisma Migrate untuk backfill, repair, dan audit. Pada PostgreSQL, Prisma Migrate tidak membungkus migrasi dengan transaksi eksplisit secara default. Tes T13 memasang transaksi dari sisi klien, sehingga bisa lulus tanpa membuktikan bahwa berkas SQL memiliki batas transaksi sendiri. Langkah pemulihan di `data.md:162–164` juga langsung mengulang `migrate deploy`, padahal Prisma mencatat migrasi gagal dan memerlukan resolusi sebelum percobaan ulang. [Transaksi migrasi PostgreSQL](https://www.prisma.io/blog/prisma-migrate-dx-primitives), [Pemulihan Prisma Migrate v7](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/patching-and-hotfixing#option-1-mark-the-migration-as-rolled-back-and-re-deploy)
  fix: Tetapkan `BEGIN` dan `COMMIT` di dalam SQL. Buktikan rollback lewat jalur deploy pada database uji. Pertahankan API dan worker dalam keadaan berhenti, verifikasi rollback, lalu catat `migrate resolve --rolled-back` sebelum mengulang deploy.

- id: D1-R2-F2
  severity: medium
  rule: BR3, BR4, BR5, DA8
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:122
  evidence: AC3 dan AC4 memakai baris 4 ROLL. Konversi totalnya adalah `4 × 2/3 = 8/3 kg` dan `4 × 1/3 = 4/3 kg`. Keduanya melanggar batas dua desimal yang diperiksa pembuatan PO di `po.service.ts:1052–1055`. AC7(4) juga perlu menyebut alokasi pendamping jika dipakai sebagai fixture PO. Satu alokasi 1,01 kg pada rasio 2/3 membutuhkan 1,515 ROLL, sementara `ordered_qty` dan `manual_qty` tersimpan pada dua desimal.
  fix: Pakai 6 ROLL dengan manual 3 ROLL di AC3. Pakai 3,03 ROLL dengan manual 0,03 ROLL di AC4, sehingga sisa setelah 2,98 adalah 0,05 ROLL dan kedua permintaan tetap parsial. Untuk AC7(4), pakai baris 1,53 ROLL dengan alokasi 1,01 dan 0,01 kg, atau gunakan bukti helper.

- id: D1-R2-F3
  severity: medium
  rule: BR14, DA2
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:147
  evidence: AC28 hanya menetapkan satu baris yang memiliki penerimaan. Setelah close pertama, `open_qty = 0,04 − 0,02 − 0,02 = 0`. Jika itu satu-satunya baris, PO menjadi `RECEIVED` menurut `coverage.utils.ts:41–47`. Amend berikutnya menjawab 422 di `amend.service.ts:138–148`, sehingga close kedua tidak tercapai. Reservasi alokasi keempat setelah close pertama masih 0,03 kg. Pada AC27, reservasi setelah close pertama masih 0,10 kg. T10 mengharapkan reservasi nol setelah setiap langkah.
  fix: Tambahkan baris kedua yang tetap terbuka ke AC28 seperti di AC27. Tetapkan reservasi setelah masing-masing close, yaitu 0,10 lalu 0 kg untuk AC27 dan 0,03 lalu 0 kg untuk AC28.

- id: D1-R2-F4
  severity: medium
  rule: BR7, BR9, BR14, DA2, DA8
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:148
  evidence: Pada AC29, `3 − 2,99 = 0,01 ROLL`. Permintaan 0,01 yang diharapkan gagal sebagai parsial justru masuk jalur close. Split berjumlah benar lalu diabaikan dan close berhasil. AC17 juga perlu memisahkan percobaan parsial 50 PCS dari close sukses. Setelah close 100 PCS, sisa baris sudah nol, sehingga penolakan berikutnya tidak membuktikan BR9.
  fix: Uji penolakan BR14 pada salinan dengan ruang lebih dari 0,01 ROLL, lalu pertahankan fixture asli untuk close 0,01. Jalankan percobaan parsial AC17 dari keadaan sebelum close.

- id: D1-R2-F5
  severity: medium
  rule: BR13, Q-D9-1, DA1
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:145
  evidence: Frasa “The same holds for 30 PCS received but not counted” tidak menetapkan hasil yang benar. Tanpa Incoming aktif, penerimaan 30 PCS yang belum dihitung memberi `open_qty = 100` dan `cancel_room_qty = 100 − 30 = 70`. Setelah pembatalan parsial 40 dan QC menghitung 30, sisa yang bisa ditutup menjadi `100 − 40 − 30 = 30 PCS`. Varian Incoming di AC26 menutup 60 PCS.
  fix: Tulis Given/When/Then terpisah untuk penerimaan yang belum dihitung. Asersikan room 70, penolakan close 100, keberhasilan parsial 40, lalu close 30 setelah QC menghitung penerimaan.

- id: D1-R2-F6
  severity: medium
  rule: BR11, S01, S05, DA11
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:165
  evidence: AB4 menjanjikan 403 untuk token tanpa izin kategori PO, termasuk saat body tidak valid. Pemegang izin `LOCAL:order` yang mengirim body tidak valid ke PO `IMPORT` lolos `requireAnyPerm` di `po.route.ts:102` dan mendapat 400 sebelum service memeriksa kategori. Skema bersama juga menolak duplikasi WO dan baris PO sebelum batch update, tetapi AB belum mencatat kontrol tersebut.
  fix: Pisahkan kasus tanpa token, tanpa izin order apa pun, dan dengan izin order kategori lain. Tetapkan hasil untuk body valid dan tidak valid. Tambahkan kontrol 400 tanpa perubahan data untuk entri WO atau baris PO yang duplikat.

- id: D1-R2-F7
  severity: medium
  rule: BR5, BR9, BR13, H06
  path: docs/modules/purchase/po-cancel-allocation-unit/ui.md:77
  evidence: AC33 menjanjikan dialog tetap dapat dibuka dengan respons API lama. API lama juga tidak mengirim `cancel_room_qty`. UI menetapkan kesetaraan dengan `open_qty` dan alasan Incoming untuk checkbox yang tidak tersedia, tetapi tidak menetapkan perilaku ketika nilainya absen. Untuk `open_qty = 10` dengan field absen, dialog tidak punya bukti bahwa Incoming menahan kuantitas.
  fix: Tetapkan perilaku checkbox dan submit saat `cancel_room_qty` absen. Gunakan pesan yang sesuai dengan data yang belum tersedia. Uji respons lama tanpa kedua field serta respons baru dengan room 0.

- id: D1-R2-F8
  severity: medium
  rule: BR1, BR12, DA9
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:98
  evidence: Inventaris melewatkan `mapWorkOrderCoverage` di `forecast/rm/rm-forecast.service.ts:553,583–615`. Pembaca daftar WO tersebut menghitung `draft_reserved_qty` dan `ordered_covered_qty` dari `allocated_qty − cancelled_qty`. Setelah pembatalan 1 ROLL pada alokasi 200 PCS dengan rasio 100, kontribusi PO yang masih tercakup adalah `200 − 100 = 100 PCS`.
  fix: Tambahkan pembaca daftar WO ke inventaris. Catat bahwa alokasi tertutup berkontribusi nol dan sertakan pembaca ini dalam bukti perubahan satuan.

- id: D1-R2-F9
  severity: medium
  rule: BR2, H06, DA9
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:100
  evidence: API menyatakan `cancelled_line_qty` tidak muncul di respons mana pun. `data.md:107` menyatakan snapshot hapus draf menyalin kolom baru. `deleted-draft.service.ts:94–107` memang mengambil seluruh objek alokasi. `:18–23,31–42,57–60` meneruskan snapshot ke respons audit dan mempertahankan key `cancelled_line_qty`.
  fix: Batasi klaim tersebut pada DTO detail PO dan respons cancel. Dokumentasikan field tambahan pada snapshot audit, termasuk perilaku untuk snapshot lama.

- id: D1-R2-F10
  severity: medium
  rule: module-documentation, H06
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:119
  evidence: Kontrak Round 2 menambah `cancel_room_qty`, tetapi dokumentasi menyatakan tidak ada koleksi Postman untuk Purchase. Koleksi ERP memuat `Cancel PO` di `apps/api/docs/postman/erp-flamboyan.postman_collection.json:17945–17979`. Contohnya juga mengirim `expected_version` sebagai string, sedangkan schema mengharuskan bilangan bulat. T24 tidak memperbarui koleksi yang dibawa oleh T82 sumber.
  fix: Catat koleksi yang ada dan perbarui contoh close dengan split kosong serta versi numerik. Dokumentasikan field respons baru dan contoh penolakan close saat room lebih kecil dari Open.

Coverage: Saya memeriksa lima dokumen modul, delta Round 2, seluruh slice review Round 1 dan DA1–DA11, materi sumber D9, serta jalur staging yang relevan. Saya memeriksa satuan, rumus parsial dan close, batas manual, presisi amend, urutan pemeriksaan, kontrak UI, inventaris pembaca dan penulis, serta urutan migrasi dan deploy. Dengan pasangan `(cancelled_line_qty dalam unit; cancelled_qty dalam kg)` dan nilai awal nol, hasil r25 adalah P1 `[(0,01; 0,03), (0; 0), (0; 0)]`, P3 `[(0,01; 0,02), (0; 0), (0; 0)]`, dan P4 `[(0,01; 0,01), (0; 0,01), (0; 0), (0; 0)]`. Ketiganya menambah pembatalan baris 0,01 unit dan menyisakan reservasi 0,17, 0,10, dan 0,08 kg. Untuk baris 0,03 unit pada rasio 10 kg/unit, alokasi 0,20 dan 0,10 kg, serta penerimaan 0,02 unit, close 0,01 memberi `P = f = 0,01` dan `T = 0`. Pasangan tersimpan `[(0,01; 0,10), (0; 0)]`, dengan reservasi 0,20 kg. Pilihan 2,98 pada AC4 benar. `2,98 ÷ 3` membulat ke 0,99 kg, sedangkan `2,99 ÷ 3` membulat ke 1,00 kg dan menutup alokasi. Desain D9 tidak membutuhkan field atau alokasi baru dari Recommendation untuk berjalan di staging.

Limitations: Review statis dan baca-saja. SHA dan base mengikuti input review. SQL D9 dan dump produksi belum tersedia untuk memverifikasi hasil deploy atau rehearsal. Tes dan gate tidak dijalankan. Saya menjalankan `bun run team:whoami` dari instruksi boot. Skrip itu memanggil Git secara internal dan gagal mengambil `origin/staging`. Tidak ada perubahan berkas.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. No new business rule (Q-D9-1 stays).
Directions labels: DB1–DB9

Directions:
- DB1 Migration transaction and recovery (D1-R2-F1, P1-R2-F1, P1-R2-F2, P2-R2-F12): the migration SQL holds its own `BEGIN;`
  and `COMMIT;` (Prisma Migrate does not wrap a PostgreSQL migration); T13 runs the real file without a harness transaction and
  proves the rollback after a write. The runbook recovery: fix the cause, run `bunx prisma migrate resolve --rolled-back
  <name>`, then `migrate deploy` (P3009 otherwise). The mutation M13-7 (FK cascade) runs its draft delete on the database that
  received the mutant SQL (P1-R2-F7, P2-R2-F13).
- DB2 Examples that reach their rule (D1-R2-F2, D1-R2-F3, D1-R2-F4, P1-R2-F4, P1-R2-F5, P2-R2-F8, P2-R2-F10): every example line
  and allocation converts to a stored 2-decimal value (`po.service.ts:1052-1055`); AC28 has a second open line so the PO stays
  open; AC27/AC28 expected reservations per allocation after each step are written out; AC29 and AC17 use a partial request that
  is not the whole remainder; M9-4 uses a case that only the closed-allocation guard refuses.
- DB3 Room semantics (D1-R2-F5, P1-R2-F9, P1-R2-F10, P2-R2-F1): write the uncounted-receipt example with its numbers (room
  100 − 30 = 70; after a partial 40 and the count of 30, the close takes 30); add a race test where the active Incoming changes on
  the same PO version and the close guard reads the room after the lock; T22 asserts no API call when the form blocks an input
  above the room, and the 422 case of C11 is a route proof only (T21), outside the detail schema check.
- DB4 Old API response without `cancel_room_qty` (D1-R2-F7, P2-R2-F3): the dialog treats an absent field as "room unknown": the
  checkbox close is hidden with the reason text, partial input is bounded by `open_qty`, and the server stays the authority.
- DB5 Readers and leaks (D1-R2-F8, D1-R2-F9, P1-R2-F3): add `mapWorkOrderCoverage` (`rm-forecast.service.ts:553, 583-615`) to the
  reader inventory and tests; the deleted-draft audit response must not expose `cancelled_line_qty` (filter it in the snapshot
  read or state it in api.md and test it) — pick filtering, and test the GET detail of the audit.
- DB6 Permission order (D1-R2-F6, P1-R2-F12, P2-R2-F15): AB4 and T9 split the two cases: no order permission of any category →
  403 by middleware before validation; order permission of another category → 400 for an invalid body, 403 from the service for
  a valid body. The shared schema rejections before the batch update are listed.
- DB7 Dialog and page (P2-R2-F2, P2-R2-F4, P2-R2-F5, P2-R2-F6, P2-R2-F7): the form schema allows rows with cancel_qty 0 and
  strips them before the request, keeping `reason` rules; T17 owns the `cancel` kind mapping in `po-detail-page.tsx:97` and
  `po-detail-actions.tsx:55`; T22 proves the result on the detail table or the CANCELLED summary and the refresh-failure warning
  through `PurchaseOrderDetailPage`; fix M17-6 (a raw network error) and M17-1 (the distributor cap).
- DB8 Mutations and tests (P1-R2-F6, P1-R2-F8, P2-R2-F9, P2-R2-F14, P1-R2-F11, P2-R2-F11, P2-R2-F16): pick mutation cases where
  the targeted guard alone decides; the race wait proof checks the second writer in pg_locks; mutation rows run after the task
  commit (N18 scratch copy from the task commit), not inside Verification; T21 normalizes `receipts[].items[].slug` too; T28 lists
  every AC proved by internal evidence (AC5, AC6, AC21, AC24, AC25) with its evidence.
- DB9 Process and records (P1-R2-F13, P1-R2-F14, P1-R2-F15, D1-R2-F10, P2-R2-F17): QA runs the O7 baseline and the CODE branch
  review coordination after the ARC records hand-off; T25 matches the scan output with each `Re-review:` line; Fork SHA = the T6
  commit (not the T5 contract SHA) and T5 compares migration checksums; align the G13–G15 mapping; update the Postman `Cancel PO`
  entry (`erp-flamboyan.postman_collection.json:17945-17979`: integer `expected_version`, allocation buckets, the close, a response
  example) and the docs line that says no Purchase collection exists.
- PS Rerun the sweep.
