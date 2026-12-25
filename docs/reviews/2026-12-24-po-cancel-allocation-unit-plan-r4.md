# PLAN review r4 — PO cancel allocation unit fix

- Reviewed SHA: 57ed383500 (delta from de2f09ea48)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice P1

Verdict: REVISE
Summary: [Certain] T5 masih menetapkan ekspor schema tanpa pasangan DTO, sehingga gate kontrak akan gagal. Perbaikan R4 menghilangkan konflik lock pada fixture Incoming, tetapi pembuktian AC26 dan AB10 masih perlu dilengkapi.

Findings:

- id: P1-R4-F1
  severity: high
  rule: H01 (R005)
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:83
  evidence: T5 memperbaiki pasangan `PurchaseOrderCancellationSchema` dan `PurchaseOrderCancellationDTO`, lalu menambahkan ekspor `CancelCapacitySchema` tanpa `CancelCapacityDTO`. `packages/shared/scripts/conventions/r005-schema-dto.ts:75–101` mewajibkan pasangan untuk setiap ekspor `*Schema`. Gate yang diwajibkan T5 akan menolak kontrak ini.
  fix: Jadikan `CancelCapacitySchema` lokal jika hanya dipakai oleh schema detail. Jika perlu diekspor, tambahkan `export type CancelCapacityDTO = z.infer<typeof CancelCapacitySchema>`.

- id: P1-R4-F2
  severity: medium
  rule: BR13, AC26, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:308
  evidence: C13 menetapkan 100 PCS dan T22 mengharapkan teks “sampai 70 PCS”. `seedCountPo(100)` memanggil `seedItemTrackingPo` tanpa opsi `lines`. Cabang default menyimpan snapshot `KG` (`tracking.fixture.ts:213–221`), dan `resolveDetail` mengutamakan snapshot itu (`po.service.ts:222–224`). Menambahkan alokasi saja memberi ruang `100 − 30 = 70` dengan label KG. Seed dasarnya juga mengisi `manual_qty = 100` (`po-item-qc.fixture.ts:63–66`), padahal kasus ini mengalokasikan seluruh 100 PCS ke WO.
  fix: Tetapkan satuan item dan baris ke PCS, rasio 1/1, dan `manual_qty = 0` sebelum membuat Incoming. Asersikan satuan dan ruang pada GET mentah yang dipakai T22.

- id: P1-R4-F3
  severity: medium
  rule: BR16, AB10, T11
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:479
  evidence: AB10 menjanjikan close dengan split kosong tanpa marker tetap diterima (`README.md:178`). T9 hanya membuktikan penolakan entri alokasi tanpa marker, keberhasilan parsial manual tanpa marker, dan keberhasilan entri dengan `LINE`. T10 menguji close dan T21 mewajibkan `LINE` pada semua fixture. Guard yang keliru mewajibkan marker untuk semua close masih dapat meloloskan pengujian yang direncanakan.
  fix: Tambahkan kontrol route di T10. Pada salinan PO AC8, kirim close 2 ROLL dengan split kosong tanpa marker. Asersikan 200, pembatalan baris 2 ROLL, pembatalan alokasi `1 × 100 = 100 PCS`, dan reservasi 0 PCS. Petakan kasus itu ke AB10.

- id: P1-R4-F4
  severity: medium
  rule: BR12, DC7, L138
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:134
  evidence: N2 menetapkan satu nama folder final dan menyatakan checksum T5 memakai nama tersebut. T5 masih mencari baris `_prisma_migrations` dengan nama tetap `20261224120000_po_allocation_cancel_unit`. T13 juga masih memilih migrasi pendahulu berdasarkan cutoff `20261224120000` (`:91`). Jika migrasi D9 diganti nama karena ada migrasi staging yang lebih baru, lookup T5 menunjuk nama lama dan cutoff T13 dapat melewatkan migrasi yang kini mendahului D9.
  fix: Ambil nama dan urutan pendahulu dari folder D9 pada checkout yang diuji. Pakai nilai yang sama untuk deploy, checksum, fixture migrasi, dan recovery.

- id: P1-R4-F5
  severity: low
  rule: H06, DC8
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:18034
  evidence: Contoh 200 menyimpan `item_count: 1`, `ordered_qty: 2`, `cancelled_qty: 2`, dan `subtotal_amount: 200000`. Jalur cancel menghitung subtotal dari kuantitas setelah pembatalan (`po.service.ts:1743–1750`, `purchase-order.shared.ts:264–268`). Untuk satu baris itu, subtotalnya `(2 − 2) × harga satuan = 0`. Validasi schema dapat lulus dengan subtotal yang keliru.
  fix: Gunakan respons mentah fixture close sebagaimana direncanakan di T24. Samakan subtotal dan total contoh desain dengan hasil fixture.

- id: P1-R4-F6
  severity: low
  rule: O6
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:93
  evidence: Kolom Files T15 dan T16 berisi `–`, walau Verification mengharuskan berkas bukti keamanan, catatan CODE review, dan baris ledger. Daftar `May write` trek BE di `:486` juga tidak mencantumkan berkas bukti keamanan BE.
  fix: Cantumkan berkas bukti keamanan sebagai keluaran T15 milik BE. Catat berkas review dan ledger T16 sebagai keluaran orchestrator.

Coverage: Delta r4, seluruh slice DESIGN dan PLAN r3 beserta DC1–DC8, lima dokumen modul, dan bagian D9 dari Recommendation r21–r25 termasuk temuan TRANSFERRED. Pemeriksaan mencakup kontrak dan kepemilikan, migrasi dua fase, cancel dan amend, detail PO, matriks BR/AC/AB, golden fixtures, N18, race R1–R4, S11, batching D09, SQL D04, serta urutan checkpoint keamanan dan CODE review. Pada R4, transaksi yang memegang lock kini menulis Incoming sebelum commit, sehingga cancel membaca ruang `100 − 60 = 40 PCS` setelah lock dilepas.

Limitations: Telaah statis. SHA dan base mengikuti input review. `team:whoami` gagal membaca `origin/staging`. Saya tidak mengubah berkas atau menjalankan perintah Git secara langsung, tes, gate, migrasi, maupun rehearsal. SQL final dan dump produksi belum tersedia untuk diperiksa.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Pada `57ed383500`, T5 akan gagal di gate kontrak karena `CancelCapacitySchema` diekspor tanpa DTO pasangannya. Aturan split kosong, pemulihan migrasi, dan tampilan C8 sudah selaras. Bukti integrasi C13, beberapa asersi mutasi, dan syarat berhenti QA masih perlu diperbaiki.

Findings:

- id: P2-R4-F1
  severity: high
  rule: H01, R005, DC2
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:83
  evidence: T5 memasangkan `PurchaseOrderCancellationSchema` dengan DTO, tetapi juga memerintahkan ekspor `CancelCapacitySchema` tanpa `CancelCapacityDTO`. `packages/shared/scripts/conventions/r005-schema-dto.ts:75–101` mewajibkan pasangan untuk setiap ekspor berakhiran `Schema`. Pelanggaran ini menggagalkan gate sebelum hand-off kontrak.
  fix: Jadikan `CancelCapacitySchema` lokal bila hanya dipakai oleh schema detail PO. Jika perlu diekspor, ekspor juga `CancelCapacityDTO`.

- id: P2-R4-F2
  severity: medium
  rule: FQ07, DS-M07, DC8
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:95
  evidence: T17 mengharapkan mock `apiFetch` menerima `/api/app/purchase/po/<slug>/cancel`. Service meneruskan `/purchase/po/<slug>/cancel` melalui `BASE` di `po.service.ts:61,231–236`. Ini juga path yang diperiksa tes lama di `po.service.test.ts:401–410`. `lib/api.ts:16,168–177` menambahkan prefiks `/api/app` setelah pemanggilan. Asersi mock akan tetap gagal setelah flag M17-6 dipulihkan.
  fix: Pakai path relatif pada asersi mock `apiFetch`. Periksa path dengan prefiks pada tes yang menjalankan `apiFetch` asli dan memalsukan `fetch`.

- id: P2-R4-F3
  severity: medium
  rule: BR13, AC26, DC4, L268
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:308
  evidence: C13 memakai `seedCountPo(100)`, yang memanggil `seedItemTrackingPo` tanpa konfigurasi unit. `apps/api/src/test/purchase/tracking/tracking.fixture.ts:213–221` menetapkan snapshot `KG` pada jalur itu. `po.service.ts:222–225` memakai snapshot tersebut untuk label, sehingga T22 akan melihat `70 KG`, sedangkan T22 mewajibkan `70 PCS`. Seed yang sama juga membuat identitas supplier, item, dan gudang acak di `po-item-qc.fixture.ts:43–50`. T21 membandingkan JSON mentah, tetapi daftar normalisasinya tidak mencakup identitas tersebut.
  fix: Tetapkan unit `PCS` dan snapshot yang cocok sebelum membuat Incoming C13. Tetapkan identitas supplier, item, dan gudang, atau normalisasikan field dinamis itu secara eksplisit sambil memeriksa relasinya.

- id: P2-R4-F4
  severity: medium
  rule: O7, DC8
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:104
  evidence: T26 memerintahkan pembaruan bukti setiap kali SHA head berbeda. Setelah pemilik mencatat head A, penggabungan commit bukti menghasilkan head B. Pemindaian pada B kembali melihat SHA berbeda walaupun cakupan kode dan hasil pemindaian sama. Syarat yang sama berulang pada setiap merge bukti.
  fix: Cocokkan hasil pemindaian dengan cakupan kode yang ditinjau. Catat SHA setiap pemindaian dan merge bukti di ledger. Akhiri putaran ketika hasil cocok dan commit berikutnya hanya memperbarui bukti.

- id: P2-R4-F5
  severity: medium
  rule: H06, L009, DC1
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:340
  evidence: M8-7 mengharapkan respons mentah GET memuat `cancel_room_qty` pada item. Mutasi ditempatkan di `mapPurchaseOrderDetail`, yang menjalankan `ResponsePurchaseOrderSchema.parse(raw)` sebelum mengembalikan hasil (`purchase-order.mapper.shared.ts:413`). Key tambahan ditolak di mapper dan GET menjawab 500 melalui `error.handler.ts:53–67`. Item dengan key tambahan tidak mencapai respons HTTP.
  fix: Jadikan kegagalan parse di mapper atau perubahan status GET dari 200 ke 500 sebagai asersi RED. Pertahankan asersi bahwa respons GREEN tidak memuat key itu.

- id: P2-R4-F6
  severity: medium
  rule: BR16, AB10, L544
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:99
  evidence: AB10 di `docs/modules/purchase/po-cancel-allocation-unit/README.md:178` menjanjikan bahwa close dengan split kosong tanpa penanda diterima. T9 hanya menguji kontrol tanpa penanda untuk pembatalan parsial manual. T21 mewajibkan `LINE` pada setiap body fixture, dan T10 tidak menetapkan close tanpa penanda. Kontrol close AB10 belum punya asersi yang membuktikan status 200.
  fix: Tambahkan kontrol route untuk close dengan split kosong tanpa `cancel_unit`. Buktikan status 200, split hasil server, nilai tersimpan, dan reservasi. Pertahankan 422 untuk body tanpa penanda yang membawa entri alokasi.

- id: P2-R4-F7
  severity: medium
  rule: Team mode, O6, O7
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:486
  evidence: T15, T18, dan T26 menugaskan BE dan FE menulis serta memperbarui bukti keamanan. Kedua baris Ownership tidak memberi izin tulis untuk file bukti tersebut. Di sisi lain, baris ARC pada `:489` memberi ARC tugas mengubah `apps/api/docs/application/purchase/po/README.md`. Aturan path pertama yang cocok di `docs/team.md:343–370` menempatkan file itu di bawah BE.
  fix: Cantumkan file bukti keamanan pada cakupan tulis masing-masing track. Tugaskan satu baris cross-link dokumentasi API kepada BE sebelum hand-off ke ARC.

- id: P2-R4-F8
  severity: low
  rule: H05, module-documentation
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:102
  evidence: T24 mengganti respons contoh Postman dengan hasil C7 yang menutup `0.02` unit. Request tersimpan pada `apps/api/docs/postman/erp-flamboyan.postman_collection.json:18004` masih meminta `cancel_qty: 2`, yaitu 100 kali kuantitas C7. Parse schema atas respons saja tidak memeriksa kecocokan pasangan tersebut.
  fix: Ambil request dan respons contoh 200 dari langkah C7 yang sama.

Coverage: Saya memeriksa delta R4, kedua catatan R3 beserta seluruh slice dan disposisi DC1–DC8, lima dokumen modul, serta carry-over D9 dari Recommendation R21–R25. Cakupan meliputi T6–T8 dan T15 bagian D9, T43–T46, T64, T79–T81, T92, golden, N18, rehearsal, QA, ledger, PRD, dan Ownership. Saya memeriksa konfigurasi Claude Opus, Codex, dan Orca, serta urutan merge ke `staging` sebelum Recommendation. Pemeriksaan juga mencakup shadcn, kontrak `@erp/shared`, jalur `apiFetch`, resend dengan versi yang sama, dan persetujuan sebelum browser. Untuk C13, room awal `100 − 30 = 70`, Open setelah cancel dan hitung QC `100 − 40 − 30 = 30`, dan reservasi akhir `100 − (40 + 30) = 30`. Untuk C8, `PurchaseOrderLinesTable` merender sel `0,01` dan `0` melalui `formatQuantity`.

Limitations: Review statis baca-saja. SHA dan base mengikuti input pengguna. Tidak ada file yang diubah. Git, tes, gate, browser, migrasi, dan rehearsal tidak dijalankan. SQL final dan dump produksi belum tersedia untuk memverifikasi hasil deploy, pemulihan, atau hitungan aktual.
## Dispositions (orchestrator, 2026-12-25)

Rule: every finding is ACCEPTED. Duplicates share one fix. No new business rule.
Process note (r3 fix launch): one `sed -i` range edit in README and a scratch copy inside packages/shared (removed before the
commit). Both break the launch constraints (Edit/Write only; scratch only in /tmp). Record them in the ledger; do not repeat.
Directions labels: DD1–DD10

Directions:
- DD1 DTO pair (D1-R4-F1, P1-R4-F1, P2-R4-F1): export `CancelCapacityDTO` with `CancelCapacitySchema` (r005); check every other
  new `*Schema` export of T5 for its DTO; the T5 Verification runs the shared gate.
- DD2 Stale-tab message reaches the old dialog (D1-R4-F2): the 422 carries a form-level detail that `handleApiFormError` maps to
  `root` (the old dialog renders `root`, `cancel-dialog.tsx:211-222`); prove it with a logic test that feeds the exact 422 body
  to `handleApiFormError` and expects the root error.
- DD3 Old-tab close claims (D1-R4-F3, P1-R4-F3, P2-R4-F6): the old dialog fills the split from `active_qty`, so it never sends an
  empty split for an allocated line. Rewrite AC36 and AB10 with the real old bodies: a line without allocation (manual-only
  close or partial, no entries, no marker) → 200; any body with allocation entries and no marker → 422. Add the close-without-
  marker 200 case to T9 or T10, so a guard that wrongly requires the marker on every close fails a test.
- DD4 Check order (D1-R4-F4): the marker check runs in the service after the category permission (403) and the BR15 refusal
  (404); AB4 bodies carry the marker; state exactly which AB4 parts are already green on staging (regression) and which part
  is new (fail-first), from the real staging order (`po.service.ts:1583-1595`).
- DD5 One migration name everywhere (D1-R4-F5, P1-R4-F4): N2 defines `<D9 migration folder>` once; the T5 checksum lookup, the
  T13 predecessor cutoff, the runbook, and the rehearsal all use it; the rename procedure updates every use.
- DD6 C13 fixture (P1-R4-F2, P2-R4-F3): seed the PO line with a PCS unit snapshot and an explicit `manual_qty` (or zero), and fixed
  supplier, item, and warehouse ids, so room 70 shows as "70 PCS" in T22.
- DD7 Service path (P2-R4-F2): T17 asserts the `apiFetch` path `/purchase/po/<slug>/cancel` (the `/api/app` prefix is added in
  `lib/api.ts`), as `po.service.test.ts:401-410` does.
- DD8 Evidence loop (P2-R4-F4): T26 updates the evidence only when the code scope changed: an empty `git diff --stat` on apps and
  packages between the recorded head and the new head keeps the evidence; a merge of an evidence commit alone never triggers it.
- DD9 Mutation M8-7 (P2-R4-F5): the mapper parse rejects an extra item key, so the kill signal is the GET test failing (500 or a
  parse error), not a key in the raw response; restate M8-7 and its expected kill.
- DD10 Ownership (P2-R4-F7): the BE and FE ownership rows may write their own security evidence files; the task that changes
  `apps/api/docs/application/purchase/po/README.md` is BE work (`docs/team.md` first-match rule), or the ARC row records the
  hand-off. Fix every low too.
- PS Rerun the sweep.
