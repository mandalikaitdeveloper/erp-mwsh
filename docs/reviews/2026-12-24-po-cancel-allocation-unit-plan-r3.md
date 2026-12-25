# PLAN review r3 — PO cancel allocation unit fix

- Reviewed SHA: de2f09ea48 (delta from c659acc10e)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice P1

Verdict: REVISE
Summary: [Certain] Pada `de2f09ea48`, T5 akan gagal di gate kontrak, respons baru akan ditolak oleh parser web lama, dan fixture R4 tidak dapat mencapai urutan commit yang direncanakan. Perhitungan AC20(2)/G20 dan tiga contoh RB1 sesuai dengan hasil yang direncanakan.

Findings:
- id: P1-R3-F1
  severity: high
  rule: H01 (conv:R005)
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:79
  evidence: `outside delta`. T5 menetapkan `export` saja untuk `PurchaseOrderCancellationSchema`. `packages/shared/scripts/conventions/r005-schema-dto.ts:75–101` mewajibkan `PurchaseOrderCancellationDTO` yang juga diekspor. Tanpa pasangan itu, `packages/shared gate` gagal sebelum kontrak dapat dikunci.
  fix: Tambahkan ekspor `PurchaseOrderCancellationDTO` dari `z.infer<typeof PurchaseOrderCancellationSchema>` ke T5. Pertahankan shape dan validasi request.

- id: P1-R3-F2
  severity: high
  rule: H06, L034
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:121
  evidence: `outside delta`. API selalu mengirim `items[].cancel_room_qty`, tetapi `PurchaseOrderItemResponseSchema` di `packages/shared/src/purchase/po/po.schema.ts:390–424` bersifat `.strict()`. Bundle web lama menjalankan parser itu untuk GET detail dan respons cancel di `apps/web/src/features/purchase/po/po.service.ts:182–184,231–236`. Satu baris dengan key baru sudah cukup untuk menggagalkan parse, termasuk pada tab yang tetap terbuka setelah deploy bersama. DB4 hanya menangani web baru yang membaca respons API lama.
  fix: Taruh `cancel_room_qty` dalam field tambahan tingkat PO yang dipetakan berdasarkan slug baris. Ikuti pola `item_quantities` di `po.schema.ts:639–641`. Uji parser lama terhadap respons baru dan pertahankan kedua teks saat nilai room belum tersedia.

- id: P1-R3-F3
  severity: medium
  rule: AB9, BR13, D14, T07
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:143
  evidence: R4 menunggu insert Incoming pada koneksi terpisah sebelum blocker melepas lock PO. Fixture di `apps/api/src/test/purchase/po/po-item-qc.fixture.ts:99–114` memasukkan header dengan `po_id`. FK di `apps/api/prisma/migrations/20261019090000_qc_incoming/migration.sql:735` membuat insert itu meminta `KEY SHARE`, yang bertentangan dengan `FOR UPDATE` pada baris PO. Insert menunggu blocker, sementara blocker menunggu insert. Room `100 − 60 = 40` tidak tercapai melalui urutan itu.
  fix: Masukkan header dan baris Incoming lewat transaksi blocker setelah PATCH terbukti menunggu. Commit transaksi itu tanpa mengubah versi PO. Buktikan 422 dengan pesan close, data tetap, dan M12-4 gagal saat room dibaca sebelum lock.

- id: P1-R3-F4
  severity: medium
  rule: D12, D14, T07, L475
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:134
  evidence: N3 menghubungkan W1 ke blocker melalui `pg_blocking_pids`, tetapi untuk W2 hanya mensyaratkan PID berbeda dengan `granted = false`. Waiter dari lock lain dapat memenuhi kondisi itu. Barrier masih dapat dilepas sebelum PATCH kedua masuk antrean PO, sehingga P1-R2-F8 baru tertutup sebagian.
  fix: Identifikasi PID kedua request. Sebelum melepas blocker, pastikan rantai `pg_blocking_pids` milik W2 mengarah ke W1 atau blocker untuk lock yang dipegang fixture.

- id: P1-R3-F5
  severity: medium
  rule: BR13, AC26, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:95
  evidence: Helper yang dirujuk T21 tidak membentuk keadaan awal C13. `seedItemReceipt` di `po-item-qc.fixture.ts:79–94` langsung membuat receipt yang masuk ke supplier coverage. Dengan 100 PCS dipesan dan 30 PCS diterima, hasilnya Open 70 dan room 70. C13 membutuhkan Open 100 dan room 70. `seedItemCountCorrection` di `:99–103,119–140` membuat Incoming `LEGACY` untuk receipt yang sudah ada dan mencatat selisih `30 − 30 = 0`. Ia tidak menjalankan transisi dari receipt `COUNT` yang belum dihitung.
  fix: Rujuk fixture atau jalur `receivePhysical` dan `countLot` dari `apps/api/src/test/qc/incoming/incoming.coverage.test.ts:36–88`. Asersikan Open 100 dan room 70 sebelum count, lalu Open dan room `100 − 40 − 30 = 30` sebelum close terakhir.

- id: P1-R3-F6
  severity: medium
  rule: O5, L111
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:440
  evidence: DB9 sudah membedakan SHA T5 dan T6. Namun, `orchestrator/SKILL.md:143–149` menetapkan Fork SHA sama dengan Contract SHA ketika O4 dijalankan. `docs/team.md:383` juga menetapkan commit kontrak sebagai SHA hand-off. Rencana mengunci kontrak di T5 dan membuat kedua worktree dari T6.
  fix: Jadwalkan pekerjaan setup milik ARC sebelum commit kontrak ditutup. Gunakan satu SHA untuk contract lock, hand-off, dan fan-out.

- id: P1-R3-F7
  severity: medium
  rule: O6, O7, L033
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:89
  evidence: T15–T16 beralih dari bukti PASS langsung ke CODE review. O6 di `orchestrator/SKILL.md:157–165` menetapkan checkpoint, disposisi temuan, dan continuation sampai track berstatus `succeeded`. Di sisi integrasi, T26 meminta scan ulang setelah dispatch tanpa menetapkan merge commit pembaruan bukti. O7 di `:186–193` mewajibkan merge sebelum scan ulang dan membatasi verifikasi antar-round CODE pada tes terdampak serta typecheck. T27 justru memerintahkan seluruh T26 berjalan lagi setelah setiap perbaikan.
  fix: Catat checkpoint dan continuation BE sebelum CODE review track. Pada T26, merge commit pembaruan bukti sebelum scan ulang. Pada T27, jalankan tes terdampak dan typecheck antar-round. Gunakan verifikasi akhir untuk perubahan kode setelah baseline.

- id: P1-R3-F8
  severity: low
  rule: RB2, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:299
  evidence: M11-3 menghasilkan kapasitas `0,01 − max(0,01, 0,02) = −0,01 kg` pada dua alokasi. Ini membuat asersi helper gagal. Namun, loop di `amend.utils.ts:175–184` melewati kapasitas nonpositif. Alokasi keempat masih menampung seluruh potongan `0,06 × 1,5 = 0,09 kg`. Mutasi helper saja tidak menjamin planner menjawab 422.
  fix: Jadikan kapasitas negatif pada helper sebagai asersi RED M11-3. Pertahankan keberhasilan planner untuk potongan 0,09 kg sebagai bukti AC21.

- id: P1-R3-F9
  severity: low
  rule: N18, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:315
  evidence: M13-9 memilih cara (b) di T13. N18 pada `:267–269` menyebut `deleteDraft` sebagai target yang diizinkan, tetapi daftar tugas untuk cara (b) melompati T13.
  fix: Tandai M13-9 sebagai mutasi scratch cara (a) pada database uji yang bermigrasi, atau tulis pengecualian T13 untuk `deleteDraft` secara eksplisit di N18.

- id: P1-R3-F10
  severity: low
  rule: DB9, H05
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:18034
  evidence: Contoh tersimpan `200 close with the empty split` hanya memuat sebagian DTO. Entri alokasinya tidak memiliki `month`, `year`, atau `approved_qty`, yang wajib menurut `packages/shared/src/purchase/po/po.schema.ts:412–421`. Contoh itu tidak dapat diparse sebagai respons detail yang T24 minta cocok dengan kode akhir.
  fix: Ambil contoh 200 lengkap dari fixture T21 dan periksa `data` dengan schema detail PO pada T24.

Coverage: Saya meninjau delta R3, lima dokumen modul, tugas P1 dan matriks BR/AC/AB, seluruh slice D9 R2 beserta DB1–DB9, serta bagian D9 dari review Recommendation R21–R25 dan temuan yang ditransfer di N10. Pemeriksaan mencakup ownership, dependensi, urutan merge, migrasi dan pemulihan, AB8–AB9, batching, guard versi, golden fixtures, N18, checkpoint keamanan, dan CODE review. Untuk G20, `4,20 ÷ 300 = 0,014 kg` per alokasi. Kapasitas dengan pembulatan ke atas adalah 0. Tanpa pembulatan, kapasitas total `3 × (0,02 − 0,014) = 0,018 kg` dapat menampung potongan 0,01 kg.

Limitations: Review statis dan baca saja. SHA dan base mengikuti input pengguna. Git, `team:whoami`, tes, gate, mutasi, dan rehearsal tidak dijalankan. SQL migrasi final dan dump produksi belum tersedia untuk memverifikasi deploy dan pemulihan.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** PLAN P2 pada `de2f09ea48` masih memiliki celah pada fixture race, bukti UI, dan beberapa asersi mutasi. Urutan merge, transaksi migrasi eksplisit, pemulihan Prisma, dan hitungan rehearsal sudah tercantum sesuai keputusan D9.

Findings:
- id: P2-R3-F1
  severity: medium
  rule: AB9, D14, T07, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:143
  evidence: R4 mengharuskan fixture Incoming commit saat blocker masih memegang lock PO. Pola lock yang dirujuk memakai `FOR UPDATE` (`po.wo-locks.test.ts:78`). Insert header oleh `po-item-qc.fixture.ts:99–109` memeriksa FK ke PO (`schema.prisma:3623`). Lock `KEY SHARE` dari FK akan menunggu blocker. Urutan itu membuat fixture tidak bisa mengubah room dari 100 menjadi `100 − 60 = 40 PCS` sebelum blocker dilepas, sehingga R4 dan M12-4 belum punya jalur verifikasi yang pasti.
  fix: Tentukan lock blocker yang kompatibel dengan pemeriksaan FK, atau seed Incoming yang belum menyumbang coverage sebelum lock lalu ubah coverage fixture saat cancel menunggu. Buktikan commit pada versi PO yang sama sebelum melepas blocker.

- id: P2-R3-F2
  severity: medium
  rule: AC26, BR13, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:254
  evidence: C13 menyebut “no Incoming”, tetapi `uncountedReceiptsCte` hanya menghitung lot yang terhubung ke Incoming dengan `coverage_rule = 'COUNT'` (`coverage.ts:88–99`). Receipt 30 PCS tanpa lot COUNT tetap masuk penghitungan receipt biasa (`:26–40`). Hasilnya `open_qty = 100 − 30 = 70` dan `cancel_room_qty = 70`, sedangkan fixture membutuhkan Open 100 dan room 70. Akibatnya, C13 gagal sebelum membuktikan M21-7.
  fix: Tulis “no active Incoming” dan seed receipt serta lot COUNT yang belum dihitung. Tetapkan transisi QC yang memasukkan 30 PCS ke coverage sebelum close terakhir.

- id: P2-R3-F3
  severity: medium
  rule: AC13, L217, P2-R2-F5
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:96
  evidence: C8 menetapkan tampilan “Dibatalkan 0,01” dan “Open 0”. `po-item-view-table.tsx:25,126–127` merender `Dibatalkan` dan `Open` sebagai header terpisah. Sel merender angka mentah `0.01` dan `0`. T17 dan T22 tidak menjadwalkan perubahan format tabel.
  fix: Pada baris item C8, asersikan sel `Dibatalkan` bernilai `0.01` dan sel `Open` bernilai `0`. Pertahankan asersi bahwa dialog sudah tertutup.

- id: P2-R3-F4
  severity: medium
  rule: DS-M07, FQ07, L009, P2-R2-F6
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:334
  evidence: M17-6 mengharapkan 2xx yang tidak bisa dibaca menjadi promise yang resolve ketika flag dihapus. `apiFetch` mengembalikan `null` pada kondisi itu (`api.ts:329–346`), lalu `ResponsePurchaseOrderSchema.parse(null)` tetap menolak promise di service (`po.service.ts:231–236`). Suite service juga mengganti `apiFetch` dengan mock (`po.service.test.ts:3`), sehingga mock yang langsung melempar `ApiOutcomeUnknownError` tidak menguji efek flag.
  fix: Uji pemanggilan `apiFetch` secara persis, termasuk path, `PATCH`, body, dan `throwOnUnknownOutcome: true`. Untuk membuktikan tipe error, jalankan `apiFetch` asli dengan mock `fetch` yang mengembalikan 2xx dengan JSON rusak. Targetkan RED pada tipe error yang berbeda.

- id: P2-R3-F5
  severity: medium
  rule: FQ08, DS-M07, P2-R2-F6
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:91
  evidence: T17 menguji jawaban resend yang hilang lagi. FQ08 meminta bukti resend yang mendapat penolakan HTTP seperti 429 atau 422 generik dan tetap berstatus tidak pasti. `use-command-outcome.ts:238–256` memproses penolakan HTTP lewat cabang yang berbeda. T17 juga menyebut perubahan slug atau versi, sedangkan identitas command memakai scope autentikasi dan slug (`use.po-command.ts:31,43`). Belum ada asersi nol request untuk resend yang mengantre offline saat scope berubah.
  fix: Tambahkan resend dengan 429 atau 422 generik. Asersikan upaya tetap tersimpan dan resend berikutnya memakai body yang sama. Uji pergantian scope saat resend mengantre dan buktikan nol PATCH setelah koneksi pulih.

- id: P2-R3-F6
  severity: medium
  rule: BR13, AC33, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:339
  evidence: M17-11 mengubah batas total menjadi `open_qty` saat `cancel_room_qty` absen. Itu sudah perilaku GREEN di T17 dan `ui.md:79`. Dengan Open 10, input 11 tetap ditahan dan parsial 4 tetap bisa dikirim. Perubahan pada batas total saja tidak memunculkan checkbox, sehingga RED yang dicatat tidak tercapai.
  fix: Mutasikan kondisi visibilitas checkbox agar room yang absen dianggap diketahui. Asersikan checkbox muncul dan teks alasan room tidak diketahui hilang. Pertahankan uji batas input secara terpisah.

- id: P2-R3-F7
  severity: medium
  rule: AB8, S01, S05, feature-execute §3
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:83
  evidence: T9 memasukkan AB4 dan AB8 ke daftar “fails first”. Route staging sudah menjalankan middleware izin sebelum validasi (`po.route.ts:102`). Schema yang dipakai route juga sudah menolak `work_order_id` duplikat dan `item_slug` duplikat (`po.schema.ts:162–174,217–229`). Kedua payload AB8 mendapat 400 sebelum service berjalan pada kode awal.
  fix: Tandai AB4 dan AB8 sebagai regresi yang harus lulus sejak baseline. Jika perlu bukti diskriminasi AB8, nonaktifkan setiap guard duplikasi secara terpisah pada salinan mutasi dan asersikan 400 beserta path yang benar.

- id: P2-R3-F8
  severity: medium
  rule: Team mode, PRD
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:112
  evidence: N1 mencatat `designed / USER` lalu `qa / QA`. T7 dan T20 tidak menugaskan pembaruan PRD. `docs/prd/README.md:24–28` menetapkan `planned / ARC` setelah start bundle, `contract-locked / BE, FE` saat hand-off kontrak, dan `built / ARC` setelah merge track. Dengan tugas yang tertulis, antrean posisi dapat tetap menunjukkan USER selama kontrak dan pekerjaan track berjalan.
  fix: Jadwalkan tiga transisi tersebut pada commit milik ARC. Tambahkan `docs/prd/README.md` ke cakupan ARC untuk hand-off kontrak dan merge track.

- id: P2-R3-F9
  severity: low
  rule: BR10, RB2, L009
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:299
  evidence: M11-3 benar menghasilkan kapasitas `0.01 − max(0.01, 0.02) = −0.01 kg` pada dua alokasi AC21. Namun, loop `amend.utils.ts:175–183` melewati `take ≤ 0`. Alokasi keempat masih dapat menampung seluruh cut `0.06 × 1.5 = 0.09 kg`. Mutasi helper saja tidak menghasilkan 422 seperti yang dicatat.
  fix: Gunakan kapasitas negatif sebagai asersi RED. Pertahankan keberhasilan cut 0.09 kg sebagai kontrol selama loop tetap melewati kapasitas nonpositif.

- id: P2-R3-F10
  severity: low
  rule: H06, module-documentation
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:18034
  evidence: Contoh tersimpan “200 close with the empty split” menyajikan `data` sebagai detail PO, tetapi tidak memuat field wajib seperti `status`, `supplier`, dan `category` (`po.schema.ts:592–599`). `postman:validate` membaca JSON koleksi dan tidak membuktikan bahwa contoh lolos kontrak PO.
  fix: Simpan respons lengkap dari fixture close dan validasi `data` dengan schema detail PO, atau beri label bahwa contoh tersebut merupakan cuplikan.

- id: P2-R3-F11
  severity: low
  rule: L485, Team mode
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:455
  evidence: Ledger mencatat launch perbaikan r2, tetapi satu-satunya `self-review SA` pada baris 452 masih mencakup BR1–BR12 dan AC1–AC25. R2 mengubah README dan UI, termasuk AB8, AB9, dan AC33. `review-loop.md:56–57` meminta commit SA dan baris ledger untuk perbaikan pada README atau UI.
  fix: Tambahkan baris SA yang menautkan commit perbaikan dan mencatat pemeriksaan atas AC, AB, dan elemen UI yang berubah.

Coverage: Saya memeriksa delta `de2f09ea48`, seluruh slice review D9 r2 dan disposisi DB1–DB9, lima dokumen modul, serta carry-over D9 dari Recommendation. Pemeriksaan mencakup T17, T21–T31, N18, golden, Ownership, ledger, PRD, persetujuan browser, dan Execution Context. Saya memeriksa konfigurasi Claude Opus, Codex, dan Orca serta syarat merge ke `staging` sebelum Recommendation. Pada AC20 kasus 2 dan G20, `4.20 ÷ 300 = 0.014 kg` per alokasi. Kapasitas total dengan pembulatan ke atas adalah 0. Mutasi tanpa pembulatan memberi `3 × (0.02 − 0.014) = 0.018 kg`, cukup untuk cut `3 ÷ 300 = 0.01 kg` pada helper.

Limitations: Review statis dan baca saja. SHA dan base mengikuti input review. Saya tidak mengubah berkas atau menjalankan Git, `team:whoami`, tes, gate, browser, migrasi, atau rehearsal. SQL D9 dan dump produksi belum tersedia untuk membuktikan hasil deploy, pemulihan, atau hitungan aktual.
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
