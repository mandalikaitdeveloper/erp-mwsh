# DESIGN review r3 — PO cancel allocation unit fix

- Reviewed SHA: de2f09ea48 (delta from c659acc10e)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice D1

Verdict: REVISE
Summary: [Certain] RB1 menghasilkan nilai tersimpan yang benar pada tiga kasus r25 dan pada penutupan tanpa alokasi yang tertutup penuh. Desain masih melanggar kompatibilitas H06, dan fixture AB9 tidak dapat membuktikan urutan transaksi yang ditetapkan.

Findings:

- id: D1-R3-F1
  severity: high
  rule: H06, BR5, BR13
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:183
  evidence: Deploy bersama masih menyisakan tab yang menjalankan web lama. Schema lama menolak `items[].cancel_room_qty` karena objek baris memakai `.strict()` (`packages/shared/src/purchase/po/po.schema.ts:390–424`). Web lama memvalidasi respons GET dan PATCH dengan schema itu (`apps/web/src/features/purchase/po/po.service.ts:182–184,231–236`). Tab lama dengan form yang sudah terbuka juga masih bisa menulis. Pada baris 4 ROLL dengan rasio 0,5 kg/ROLL, alokasi 1 kg dan manual 2 ROLL, pembatalan parsial 2 ROLL dari distributor lama mengirim 1 ROLL alokasi dan 1 ROLL manual. API baru menerima split itu dan menyisakan reservasi 0,50 kg. Distributor baru mengirim 2 ROLL alokasi dan menyisakan 0 kg. Tab lama kemudian dapat menolak respons dari penulisan yang sudah berhasil.
  fix: Letakkan `cancel_room_qty` di field respons yang kompatibel dengan parser lama. Tetapkan mekanisme pergantian versi yang mencegah form lama mengirim PATCH setelah deploy. Uji kedua arah kompatibilitas.

- id: D1-R3-F2
  severity: medium
  rule: AB9, BR13, D14
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:175
  evidence: R4 menyuruh koneksi terpisah memasukkan Incoming 60 PCS saat transaksi penghalang masih memegang lock PO (`docs/plans/2026-12-24-po-cancel-allocation-unit.md:143–146`). Insert parent Incoming memeriksa FK `qc_incomings_po_id_fkey` (`apps/api/prisma/migrations/20261019090000_qc_incoming/migration.sql:735`). Pemeriksaan tersebut meminta `FOR KEY SHARE`, yang menunggu lock `FOR UPDATE` pada PO. Insert tidak bisa commit pada titik yang ditetapkan R4. [Pemeriksaan FK PostgreSQL](https://www.postgresql.org/message-id/24799.1412951564%40sss.pgh.pa.us) · [Konflik lock PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html)
  fix: Tulis Incoming dalam transaksi yang memegang lock PO. Buktikan request close sudah menunggu sebelum transaksi itu commit. Periksa bahwa versi tetap sama, ruang menjadi `100 − 60 = 40` PCS, dan close menjawab 422 tanpa menulis.

- id: D1-R3-F3
  severity: medium
  rule: BR13, AC26
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:148
  evidence: AC26(2) dan C13 menyebut 30 PCS diterima tetapi belum dihitung tanpa Incoming. Query staging hanya menghitung kuantitas tersebut melalui lot yang terhubung ke Incoming dengan `coverage_rule = 'COUNT'` (`apps/api/src/lib/purchase-coverage/coverage.ts:88–99`). Tanpa row Incoming itu, pengurang 30 tidak terbentuk, sehingga fixture tidak membuktikan `100 − 30 = 70` PCS.
  fix: Tetapkan lot 30 PCS pada Incoming `COUNT` yang sudah diterima dan belum dihitung. Nyatakan bahwa tidak ada Incoming berstatus `AWAITING_RECEIPT`. Pertahankan ekspektasi ruang 70 PCS dan close 30 PCS setelah pembatalan 40 dan hitung QC 30.

- id: D1-R3-F4
  severity: medium
  rule: AB4, BR11, BR15
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:170
  evidence: AB4(3) menetapkan 403 untuk body valid dari pemegang izin kategori lain. `flow.md:216–218` dan T9 menempatkan pemeriksaan `rm_id` sebelum izin kategori. Untuk PO IMPORT lama yang memiliki baris RM, token `LOCAL:order` dengan body valid mendapat 404 dari BR15. Pada PO IMPORT berbasis item, request tersebut mendapat 403.
  fix: Periksa izin kategori PO sebelum guard RM. Pertahankan 404 BR15 bagi pemegang izin kategori yang tepat. Tambahkan kontrol AB4 untuk PO lama.

- id: D1-R3-F5
  severity: medium
  rule: BR13, AC26, AC33
  path: docs/modules/purchase/po-cancel-allocation-unit/ui.md:78
  evidence: Pesan saat ruang diketahui menawarkan pembatalan sebagian walau ruangnya 0. Pesan itu juga menyarankan membatalkan Incoming ketika penyebabnya barang yang sudah diterima, padahal jalur QC menolak pembatalan setelah penerimaan (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:189–194`). Untuk ruang yang tidak diketahui, AC33(1) meminta pesan saat input 11 dan `open_qty` 10, tetapi `ui.md:79` hanya menetapkan template pesan dengan `cancel_room_qty` yang absen.
  fix: Gunakan pesan untuk ruang diketahui yang tetap benar saat ruang 0 dan mengarahkan penerimaan yang belum dihitung ke QC. Tetapkan pesan validasi terpisah untuk ruang yang belum tersedia, dengan `open_qty` sebagai batas input.

- id: D1-R3-F6
  severity: medium
  rule: BR12, DB1, L138
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:178
  evidence: Runbook mengunci nama `20261224120000_po_allocation_cancel_unit`, sementara `data.md:185–186` mengharuskan penggantian nama bila migrasi staging mendahuluinya. Setelah penggantian nama, perintah pemulihan menunjuk entri yang salah. Langkah ini juga berlaku untuk semua kegagalan `migrate deploy`, meski `--rolled-back` memerlukan entri migrasi gagal yang sesuai. [Pemulihan migrasi Prisma](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/patching-and-hotfixing)
  fix: Verifikasi entri gagal D9 dan rollback SQL sebelum menjalankan `migrate resolve --rolled-back`. Pakai nama folder migrasi yang benar-benar dideploy. Jika status atau efek SQL berbeda dari ekspektasi, pertahankan penghentian writer dan selesaikan rekonsiliasi sebelum deploy ulang.

- id: D1-R3-F7
  severity: low
  rule: DB9, H06
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:18034
  evidence: Contoh 200 yang dirujuk `api.md:134–142` tidak lolos `ResponsePurchaseOrderSchema`. Body contoh hanya berisi `slug`, `version`, dan `items` pada `data`. Schema mewajibkan field lain, termasuk `supplier` dan `status`, serta `month`, `year`, dan `approved_qty` pada setiap alokasi (`packages/shared/src/purchase/po/po.schema.ts:412–420,592–637`).
  fix: Gunakan respons detail lengkap yang lolos schema bersama untuk contoh 200.

Coverage: Saya memeriksa lima dokumen desain, delta r3, kedua catatan review r2 dan disposisi DB1–DB9, serta aturan D9 yang dipindahkan dari Recommendation. AB8 sesuai dengan guard duplikat pada schema bersama. Pada AC20(2)/G20, `4,20 ÷ 300 = 0,014` kg dan kapasitas tiap alokasi menjadi 0 setelah pembulatan ke atas ke 0,02 kg. Tanpa pembulatan itu, kapasitas total `3 × 0,006 = 0,018` kg dapat menampung pemotongan 0,01 kg. Dengan pasangan `(cancelled_line_qty; cancelled_qty)`, hasil r25 P1 adalah `[(0,01; 0,03), (0; 0), (0; 0)]`, P3 `[(0,01; 0,02), (0; 0), (0; 0)]`, dan P4 `[(0,01; 0,01), (0; 0,01), (0; 0), (0; 0)]`. Reservasinya masing-masing 0,17, 0,10, dan 0,08 kg. Untuk baris 0,03 unit pada rasio 10 kg/unit, alokasi 0,20 dan 0,10 kg, serta penerimaan 0,02 unit, close 0,01 mengisi sebagian alokasi pertama. Hasilnya `[(0,01; 0,10), (0; 0)]`, dengan reservasi 0,20 kg. Backfill dan repair tetap satu transaksi dan urutan migrasinya mendukung staging tanpa field baru Recommendation.

Limitations: Review statis baca-saja. SHA dan base mengikuti input pengguna. Saya tidak mengubah berkas atau menjalankan Git, `team:whoami`, tes, maupun gate. SQL D9 dan dump produksi belum tersedia untuk memverifikasi deploy atau rehearsal.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. No new business rule.
Orchestrator (ARC) decision: the existing rule H06 / L034 decides P1-R3-F2 and D1-R3-F1 ("Never add a key to a `.strict()`
response schema that a deployed client parses; add the data in a new field elsewhere"). The Recommendation contract already
follows it with PO-level maps (`item_extras`, `recommendation_lines`, `po.schema.ts`).
Directions labels: DC1–DC8

Directions:
- DC1 No new key in strict objects (D1-R3-F1, P1-R3-F2): move `cancel_room_qty` and `allocations[].active_line_qty` out of the
  strict item and allocation objects into ONE optional PO-level map (for example `cancel_capacity: record<item slug, {
  room_qty, allocations: record<allocation id, active_line_qty> }>`), like `item_extras`. An absent map means "room unknown"
  (DB4). Check every other new response key of this branch against the strict schemas. Update api.md, ui.md, T5, T15, T17, the
  examples, and the Postman entry.
- DC2 DTO pair (P1-R3-F1): export `PurchaseOrderCancellationDTO` with `PurchaseOrderCancellationSchema` (r005 convention); the
  T5 Verification runs `packages/shared gate`.
- DC3 R4 barrier (D1-R3-F2, P1-R3-F3, P2-R3-F1): the Incoming insert takes a KEY SHARE lock on the PO through its FK, so it
  waits for a blocker that holds FOR UPDATE. Redesign R4 with a barrier that lets the Incoming commit while the cancel waits
  (for example the blocker holds a lock the insert does not need), and prove the order with pg_blocking_pids.
- DC4 Uncounted receipt (D1-R3-F3, P1-R3-F5, P2-R3-F2): on staging a received but not counted quantity exists only through an
  Incoming lot with `coverage_rule = 'COUNT'` (`coverage.ts:88-99`). Rewrite AC26(2) and C13 with that real state and a fixture
  that produces Open 100 and room 70; a plain receipt lowers Open instead.
- DC5 Check order (D1-R3-F4): define the order of the BR15 refusal (`rm_id`, 404) and the category permission (403); align AB4
  and T9 with the real order; test an old IMPORT PO with RM lines and a token of another category.
- DC6 Dialog texts and table (D1-R3-F5, P2-R3-F3): room 0 offers no partial cancel; a received-not-counted cause tells the user
  to wait for the QC count (QC refuses a cancel after a receipt, `incoming.service`), not to cancel the Incoming; C8 expects the
  number format that the view table really renders, or T17/T22 own a format change.
- DC7 Migration name (D1-R3-F6): one procedure: if staging gets a later migration first, rename the folder before the merge;
  the runbook recovery command takes the final folder name.
- DC8 Tests and process (P1-R3-F4, P1-R3-F6, P1-R3-F7, P2-R3-F4 to P2-R3-F8, and every low): W2 is linked to the PO lock with
  pg_blocking_pids; Fork SHA = contract SHA (O4: put the T6 setup change in the lock commit or make T6 part of T5); O6 runs
  checkpoint → disposition → continuation to `succeeded` before the CODE review; T26 names the merge commit of an evidence
  update; fix M17-6, M17-11, M11-3, M13-9; T17 proves the FQ08 resend with an HTTP rejection (429, generic 422); AB4 and AB8 are
  regressions (already green), not fails-first; PRD statuses follow `docs/prd/README.md:24-28` with the task that writes each;
  every stored example parses with `ResponsePurchaseOrderSchema`; add the SA self-review row for the r2 README and UI changes.
- PS Rerun the sweep.
