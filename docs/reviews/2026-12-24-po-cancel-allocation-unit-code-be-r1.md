# CODE review r1 — PO cancel allocation unit (D9), track be

- Reviewed commit: 2234931bbc (range fb904f107c^..2234931bbc: the contract lock and T8–T15, apps and packages, branch bugfix/po-cancel-allocation-unit-be)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices (B1 cancel, B2 amend and readers, B3 contract, migration, golden)
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-opus-5-5 for the contract and T8, claude-sonnet-5-5 for T9–T15), Orca workers
- Verdict: REVISE (B1: 1 medium, 5 low; B2: APPROVED, 3 low; B3: 1 high (design), 1 medium, 5 low). The two mediums are one defect
- Round: 1
- Review checkout: detached scratch checkout at 2234931bbc; `git status --short` empty before and after

## Slice B1

Verdict: REVISE
Summary: [Certain] Migrasi D9 dapat membulatkan `cancelled_qty` dua kali dan menutup alokasi yang masih memiliki sisa 0,01 dalam satuan item. Implementasi cancel saat runtime memakai konversi eksak sesuai BR4.

Findings:
- id: B1-R1-F1
  severity: medium
  rule: BR4, BR12, BR14, D07
  path: apps/api/prisma/migrations/20261224120000_po_allocation_cancel_unit/migration.sql:93
  evidence: Dengan nilai lama `20000.00`, rasio `12000003001/12000000001`, dan alokasi `20000.01`, hasil eksak adalah `20000.005 − 1/2400000000200`. BR4 menghasilkan `20000.00`, sehingga reservasi tersisa `0.01`. Pembagian `numeric` PostgreSQL pada kasus ini menghasilkan `20000.005000000000`. `ROUND(..., 2)` lalu menyimpan `20000.01`, sehingga BR14 menutup alokasi dan reservasi menjadi `0`. [Implementasi pembagian numeric PostgreSQL](https://github.com/postgres/postgres/blob/REL_14_STABLE/src/backend/utils/adt/numeric.c#L8612-L8627)
  fix: Hitung sen dengan `div(200 * cancelled_line_qty * n + d, 2 * d) * 0.01`. Tambahkan kasus regresi migrasi tepat di bawah ambang setengah sen.
- id: B1-R1-F2
  severity: low
  rule: BR6, T01
  path: apps/api/src/test/purchase/po/po.cancel-allocation-unit.test.ts:283
  evidence: Tes batas manual AC10 dan AC11 memakai rasio `1/1`. Keduanya tetap lulus jika service menjumlah `cancelled_qty` pada `po.service.ts:1723`. Setelah cancel pertama AC1, batas manual yang benar adalah `1 − (1 − 1) = 1 ROLL`. Penjumlahan kolom yang salah memberi `1 − (1 − 100) = 100`, sehingga cancel manual `1.01 ROLL` lolos meski Open masih `2 ROLL`.
  fix: Setelah cancel pertama AC1, kirim cancel manual `1.01 ROLL`. Tegaskan respons `422` dan verifikasi bahwa data tetap sama.
- id: B1-R1-F3
  severity: low
  rule: RB1, T01
  path: apps/api/src/test/purchase/po/po.cancel-close.test.ts:231
  evidence: AC13–AC15 dan golden G13–G15 hanya menguji hasil `floor2` sebesar `0`. Untuk rasio `0.4 kg/unit`, alokasi `0.01` dan `0.03 kg`, serta close `0.09` dari line `0.10` setelah penerimaan `0.01`, alokasi kedua mendapat fill eksak `0.09 − 0.025 = 0.065`. RB1 menyimpan `0.06` unit dan `half_up2(0.06 × 0.4) = 0.02 kg`. Alokasi pertama mendapat `0.09 − 0.06 = 0.03` unit dan menyimpan `0.01 kg`.
  fix: Tambahkan kasus close yang memeriksa kedua kolom ketika fill pecahan menghasilkan `floor2` positif.
- id: B1-R1-F4
  severity: low
  rule: T07, AB7
  path: apps/api/src/test/purchase/po/po.cancel-locks.test.ts:184
  evidence: R3 memeriksa status HTTP `409` dan data tersimpan. Respons dengan kode konflik lain tetap lulus, padahal AB7 mensyaratkan `STALE_PURCHASE_ORDER_VERSION` untuk cancel yang kalah.
  fix: Tegaskan juga `code` pada body respons cancel di R3.
- id: B1-R1-F5
  severity: low
  rule: T10, BR14
  path: apps/api/src/test/purchase/po/po.cancel-close.test.ts:354
  evidence: Setelah amend pada AC28, tes hanya membaca reservasi. Perubahan `cancelled_line_qty` dari `0.00` menjadi `0.01` pada alokasi ketiga tetap lolos pada langkah itu karena `0.01 − 0.01 = 0` di kedua keadaan. T10 meminta kedua kolom dibaca setelah amend.
  fix: Tegaskan seluruh pasangan `cancelled_line_qty` dan `cancelled_qty` segera setelah amend.
- id: B1-R1-F6
  severity: low
  rule: T15
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:661
  evidence: `Ledger be` kosong di checkout review. Bukti keamanan mencatat hasil beberapa gate, tetapi hasil M8–M14 dan checkpoint `succeeded` yang diminta T15 tidak tercatat di ledger.
  fix: Catat hasil mutation check dan checkpoint T15 dengan referensi commit yang diperiksa.

Coverage: Diff B1 pada `2234931bbc`, kontrak cancel dan pembulatan migrasi, `cancel_capacity`, batas partial dan manual, split close RB1, marker BR16, urutan versi dan status, serta lock PO dan supplier → item → WO. Saya membaca enam berkas tes B1, golden G1–G20, rencana, desain yang disetujui, dan bukti keamanan. Pembacaan dan penulisan alokasi memakai operasi batch.

Limitations: Review statis memakai diff yang disediakan. SHA dan ancestry staging tidak diverifikasi karena Git dilarang. Tes, gate, dan rehearsal dump produksi tidak dijalankan.

## Slice B2

Verdict: APPROVED
Summary: [Certain] Review CODE ronde 1 untuk slice B2 pada commit `2234931bbc` menemukan tiga temuan low. Amend menjaga batas pembatalan eksak, dan pembaca yang diperiksa memakai `cancelled_qty` tersimpan untuk alokasi tertutup.

Findings:

- id: B2-R1-F1
  severity: low
  rule: BR1, BR14, T01
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts:315
  evidence: Fixture memakai `rm_id` tanpa rasio dan langsung mengisi kedua kolom pembatalan. Pada rasio yang disebut di tes, `0,30 × 100 = 30 PCS`, sama dengan nilai tersimpan. Kasus ini tidak menangkap pembaca yang menghitung ulang `cancelled_qty` pada alokasi tertutup dengan rasio.
  fix: Jalankan cancel 1 ROLL pada baris item berasio 100/1. Tambahkan kasus AC28 pada WO terpisah. Nilai tersimpan memberi cakupan `0,01 − 0,01 = 0 kg`, sedangkan penghitungan ulang dari `cancelled_line_qty = 0` memberi `0,01 kg`.

- id: B2-R1-F2
  severity: low
  rule: H06, L034
  path: apps/api/src/test/purchase/po/po.deleted-draft-cancel-unit.test.ts:90
  evidence: Pemeriksaan rekursif menemukan `cancelled_qty` pada baris PO walaupun seluruh `allocations` hilang dari respons. Tes masih bisa lulus saat data alokasi publik terhapus.
  fix: Periksa `snapshot.items[0].allocations[0]` langsung. Pastikan snapshot tersimpan memuat `cancelled_line_qty: "1"`, dan respons tetap memuat `cancelled_qty: "100"` pada alokasi yang sama.

- id: B2-R1-F3
  severity: low
  rule: N18, T15
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:661
  evidence: Ledger BE pada plan yang diberikan masih kosong. Hasil kontrol awal, mutasi, pemulihan, dan kontrol akhir yang diwajibkan N18 belum tercatat di sana.
  fix: Catat hasil mutasi yang sudah dijalankan beserta commit dan bukti keluarannya di ledger BE.

Coverage: Pembaca dan penulis kedua kolom pembatalan, presisi dan kapasitas amend, jalur 422 `items[i].ordered_qty`, snapshot penghapusan draft, audit repair, serta lima berkas tes B2. Dari kode dan fixture, cakupan terpesan WO adalah `50 + (200 − 100) + (30 − 30) = 150 PCS`. Reservasi totalnya `20 + 150 = 170 PCS`, dengan sisa `1.000 − 170 = 830 PCS`.

Limitations: Pemeriksaan statis memakai diff, sumber lokal, dan bukti keamanan dari penulis. Git, tes, dan gate tidak dijalankan sesuai instruksi. Deploy pada staging dan migrasi terhadap data produksi belum diverifikasi dalam review ini.

## Slice B3

Verdict: REVISE
Summary: [Certain] Migrasi dapat menghidupkan kembali reservasi Work Order pada baris PO yang sudah ditutup. Pembulatan ganda juga dapat menyimpan kuantitas yang salah. Kontrak `cancel_capacity` berada di tingkat PO dan kompatibel dengan parser respons lama.

Findings:
- id: B3-R1-F1
  severity: high
  rule: design, BR12, BR14, RA1
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:157
  evidence: Baris 200 ROLL dengan rasio 0,5 kg/ROLL, alokasi 100 kg, tanpa kuantitas manual dan tanpa penerimaan dapat ditutup lewat dialog lama. Dialog mengirim total 200, alokasi `min(100, 200) = 100`, dan manual `200 − 100 = 100` (`cancel-dialog.tsx:59`). Writer lama menyimpan `cancelled_qty = 100`, sehingga reservasi WO nol. Migrasi menerapkan `100 × 0,5 = 50 kg` (`migration.sql:90`), sehingga reservasi kembali menjadi `100 − 50 = 50 kg` meski baris sudah ditutup. Jika baris lain masih terbuka, PO tetap `ORDERED` dan pembaca reservasi tetap menghitung 50 kg itu (`po.service.ts:995`).
  fix: Tetapkan aturan perbaikan untuk penutupan historis yang dapat dikonfirmasi. Pertahankan reservasi nol pada kasus tersebut dan rekonsiliasi kasus ambigu sebelum deploy. Pertahankan kuantitas manual yang tersimpan sesuai Q-R23b.
- id: B3-R1-F2
  severity: medium
  rule: BR4, BR12, D07
  path: apps/api/prisma/migrations/20261224120000_po_allocation_cancel_unit/migration.sql:93
  evidence: Untuk nilai lama `249999999.99`, rasio `99999999999/99999999997`, dan alokasi `250000000.00`, hasil eksak adalah `249999999.995 − 1/(200 × 99999999997)`. Pembulatan langsung menghasilkan `249999999.99`. PostgreSQL membulatkan hasil `/` ke `249999999.99500000` lebih dulu, sehingga `ROUND(..., 2)` menyimpan `250000000.00` dan menutup alokasi yang seharusnya masih menyisakan `0.01`. [Implementasi pembagian `numeric` PostgreSQL](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/utils/adt/numeric.c#L9314-L9377)
  fix: Hitung dalam satuan seperseratus dengan hasil bagi bulat dan sisa eksak. Tambah satu ketika dua kali sisa mencapai penyebut, lalu konversi hasil ke skala dua desimal.
- id: B3-R1-F3
  severity: low
  rule: D04, R010
  path: apps/api/prisma/migrations/20261224120000_po_allocation_cancel_unit/migration.sql:111
  evidence: `INSERT` mengandalkan `DEFAULT CURRENT_TIMESTAMP` pada kolom `TIMESTAMP(3)` di baris 29. Pada sesi `Asia/Jakarta`, pukul 03.00 UTC tersimpan sebagai 10.00 dan dibaca Prisma sebagai 10.00 UTC. Waktu audit bergeser tujuh jam. Aturan penyimpanan UTC ada di `apps/api/docs/DATABASE.md:278`.
  fix: Isi `repaired_at` secara eksplisit dengan `NOW() AT TIME ZONE 'UTC'` pada `INSERT`.
- id: B3-R1-F4
  severity: low
  rule: T13, M14-4
  path: apps/api/src/test/golden/po-cancel-allocation-unit.golden.test.ts:91
  evidence: Runner membuat sendiri hasil `refused` melalui `greaterThan(capacity)`. Jika guard di `po.service.ts:1724` dihapus, G9 tetap menghasilkan `50 > 0` dan lulus meski service tidak lagi menolak permintaan.
  fix: Buat G9 memanggil validasi produksi yang benar-benar menolak kuantitas manual di atas kapasitas.
- id: B3-R1-F5
  severity: low
  rule: T13, AC11, M14-9
  path: apps/api/src/test/golden/po-cancel-allocation-unit.json:373
  evidence: G12 memeriksa permintaan manual 0 dan 10 serta penutupan 150. Kasus yang disetujui juga mencakup pembatalan parsial 100 PCS pada alokasi dengan kuantitas manual 0. Runner hanya membandingkan 0 dengan kapasitas manual sehingga tidak memeriksa hasil pembatalan 100 PCS.
  fix: Tambahkan langkah pembatalan parsial 100 PCS yang menjalankan jalur produksi. Periksa hasil diterima dan kedua kuantitas pembatalan alokasi menjadi 100.
- id: B3-R1-F6
  severity: low
  rule: T13, M13-10
  path: apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts:32
  evidence: Mutasi M13-10 menghapus `BEGIN;` dan `COMMIT;`. Pada jalur T13(7), `withInjectedFailure` langsung melempar karena `COMMIT;` hilang. Eksekusi tidak mencapai `prisma("migrate", "deploy")` di baris 368 sehingga jalur itu tidak menghasilkan bukti tentang rollback Prisma untuk mutasi tersebut.
  fix: Tambahkan kegagalan di akhir salinan SQL saat `COMMIT;` sengaja dihapus. Catat hasil Prisma dan keadaan database dari koneksi baru.
- id: B3-R1-F7
  severity: low
  rule: T15, N18
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:661
  evidence: `Ledger be` pada plan yang tersedia hanya berisi header. T15 meminta empat hasil untuk tiap mutasi M8–M14, hasil `check:golden` beserta SHA dan base, serta baris self-review dan checkpoint. Bukti keamanan mencatat hasil `check:golden`, tetapi tabel tersebut belum memuat bukti yang diwajibkan T15.
  fix: Isi ledger BE dengan hasil mutasi, referensi pemeriksaan golden, self-review, dan hasil checkpoint.

Coverage: Saya menelaah diff B3, schema Prisma, migrasi, kontrak shared, tes migrasi dan retensi audit, fixture G1–G20, runner, daftar golden, serta bukti keamanan. Migrasi memiliki `BEGIN` dan `COMMIT` eksplisit, tanpa `DROP`, dan urut setelah `20261214140000_po_qc_item_key` serta sebelum migrasi Recommendation. SQL tidak mengubah kuantitas manual. Laporan read-only Q-R23b dijadwalkan pada rehearsal T23. Runner memeriksa setiap path dalam `expected`.

Limitations: Review ini statis. Saya tidak menjalankan Git, tes, atau gate. Keberadaan baris yang terdampak pada database produksi dan hasil rehearsal T23 belum diverifikasi.

## Dispositions (orchestrator, ARC)

The fix owner is the be track. Lows are fixed on this branch too. Two process lows are rejected with evidence.

- B3-R1-F1 (high, design): accepted. User decision Q-D9-2 (2026-12-25, "Terapkan aturan close"): a closed line (open 0, line `cancelled_qty` above 0) is repaired by a replay of the close storage rule (RA1, RB1) from a fresh state, not by the conversion. The docs are updated on the plan branch (`0bf53d7ec4`: data.md → Repair steps 5 and 6, README Q-D9-2). Implement it in the migration; exclude closed lines from the step 3.2 refusal; audit each changed row; add migration tests: the finding's case (200 ROLL at 0.5 kg per ROLL, allocation 100 kg, old split 100 + 100, closed) ends with reservation 0; a closed line with a receipt ends with the RB1 partly filled allocation; an open line keeps the conversion. Use the open quantity of the production coverage reader; if SQL cannot reproduce it exactly, stop with Outcome: checkpoint and the evidence.
- B1-R1-F1, B3-R1-F2 (medium, one defect): accepted. Round half up in whole cents with integer arithmetic, `div(200 × a × n + d, 2 × d) × 0.01`, never `ROUND(a × n ÷ d, 2)` (data.md step 6). Add the two counterexamples of the findings as migration test cases.
- B3-R1-F3 (low): accepted. Write `repaired_at` as `NOW() AT TIME ZONE 'UTC'`.
- B1-R1-F2, B1-R1-F3, B1-R1-F4, B1-R1-F5 (low): accepted. Add the manual bound case on a ratio line after the AC1 cancel (1.01 ROLL answers 422, no change); a close case with a positive `floor2` share (ratio 0.4 kg per unit, the finding numbers), both columns asserted; assert `code` `STALE_PURCHASE_ORDER_VERSION` in R3; assert both columns right after the amend of AC28.
- B2-R1-F1, B2-R1-F2 (low): accepted. Use a ratio 100/1 item line with a real cancel in the WO list test, plus the AC28 case; assert the allocation of the snapshot directly.
- B3-R1-F4, B3-R1-F5, B3-R1-F6 (low): accepted. G9 calls the production validation that refuses; G12 runs the partial cancel of 100 PCS through the production path; the M13-10 path appends a failure after the removed `COMMIT;` and records the Prisma result and the database state from a new connection.
- B1-R1-F6, B2-R1-F3, B3-R1-F7 (low): rejected. The ledger is on the plan branch `bugfix/po-cancel-allocation-unit` (rows T8–T15 with the mutation results, the golden check, and the T15 self-review), not in the track checkout.
