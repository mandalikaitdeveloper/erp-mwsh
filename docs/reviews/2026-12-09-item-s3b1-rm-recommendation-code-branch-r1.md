# CODE review branch r1 — item S3b-1 RM Recommendation

- Reviewed commit: af3e2dae0 (whole branch; diff ae86ce964..af3e2dae0, ae86ce964 = origin/staging with #855; 237 code files)
- Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only`; 27 slices of at most 10 files (13 be and 10 fe slices of the track reviews, 4 new slices)
- Stage: O7 whole-branch CODE review, QA phase (team mode, QA holder coordinates)
- Result: REVISE — 11 medium (8 accepted, 3 rejected with evidence; slice 8 F2 and slice 24 F1 are one finding), 9 low (all accepted), 0 high
- Fix dispatches: be-br1 (contract, API, API tests), fe-br1 (web); orchestrator: ui.md, Postman, plan ledger

## Slice 1

Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan temuan high atau medium pada slice 1. Perubahan stok live memakai filter gudang dan kondisi yang sesuai BR8, dan pembacaan Work Order Discontinue mengecualikan baris item sambil mempertahankan baris lama.

Findings:
- Tidak ada.

Coverage: `AGENTS.md` (baris 1–150); katalog aturan backend dan frontend; checklist backend code review dan security review; testing policy; diff slice 1 dan `slice1.files`; `forecast.stock.shared.ts`; `recipe-bom.utils.ts`; `material.service.ts`; `ItemStockBalance` di `schema.prisma`; BR8 dan AC10–AC11 di README; disposisi review BE r1 dan r2. File frontend dan shared tidak termasuk slice ini.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak memeriksa semua isi tes dalam diff; review difokuskan pada hunks perubahan dan kode produksi terkait. Bukti security PASS diterima dari konteks tugas, bukan diverifikasi ulang.

## Slice 2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice 2. Pembacaan item untuk fingerprint, grup sign-off, BOM, dan riwayat selaras dengan konteks yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md (baris 1–150); indeks aturan backend dan frontend; checklist backend-code-review; `docs/modules/forecast/rm-items/README.md` dan `flow.md`; plan (baris 1–150); diff slice 2; `sign-off-content.shared.ts`; `code-be-r1.md` dan `code-be-r2.md` untuk disposisi review sebelumnya.

Limitations: Tidak membuka seluruh `data.md`, `api.md`, `ui.md`, maupun seluruh plan dan checklist security; tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Slice 3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang masih terbuka pada branch. Ada satu celah uji berseverity low: AC2 belum membuat RM lama memiliki resep dan stok seperti yang disyaratkan.

Findings:
- id: F1
  severity: low
  rule: T01/T02
  path: apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts:74
  evidence: AC2 meminta RM lama dengan baris resep dan stok. Tes membuat resep untuk item R1 pada baris 77, lalu hanya menambahkan Work Order untuk RM lama pada baris 79–80. Jadi tes belum memastikan resep atau stok RM lama tidak memengaruhi hasil.
  fix: Tambahkan resep legacy dan stok untuk RM lama, lalu pastikan RM tersebut tetap tidak muncul atau memengaruhi hasil baca.

Coverage: AGENTS.md yang diberikan; katalog aturan backend dan frontend; checklist backend/frontend code review dan security review; testing policy; README, flow, data, api, dan ui modul; plan, notes N1–N6, ledger, disposisi review sebelumnya, serta bukti security PASS; file `slice3.files`; diff slice 3 pada hunk yang relevan; `rm-forecast.db.shared.ts` dan tes baca saat ini.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak membuka file terhapus yang dikecualikan. Saya meninjau diff slice 3 secara terarah dan memakai disposisi review sebelumnya untuk bagian branch lainnya; saya tidak membaca ulang seluruh diff 4.510 baris.

### Disposition

- Slice 3 F1 (low): accepted. AC2 needs an old RM with its own legacy recipe and stock rows; the test seeds only a legacy Work Order (`rm-forecast.read.shared.test.ts:79-80`). Fix: be-br1.

## Slice 4

Verdict: REVISE  
Summary: [Certain] Detail dan drill-down Open PO menerima item yang eligible secara umum, tetapi tidak memastikan item itu masuk scope Recommendation untuk periode tersebut. Ini melanggar BR1 dan kontrak API yang mengharuskan item di luar scope menjawab 404.

Findings:
- id: F1
  severity: medium
  rule: BR1, BR3, S05
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:252-255
  evidence: `getForecastRmDetail` memuat kebutuhan, lalu hanya menolak item di luar sumber kebutuhan jika `item.is_others`. Scope daftar selalu membatasi semua item ke `needs` (`rm-planning.scope.shared.ts:55-57`). Karena itu, RM non-Others atau FG berflag tanpa sumber kebutuhan dapat menerima detail, termasuk catatan dan Work Order, meski tidak muncul di daftar. `getForecastRmOpenPo` hanya memanggil `loadPlannedItem` (baris 271), tanpa pemeriksaan sumber kebutuhan. API mendokumentasikan 404 untuk item yang tidak eligible.
  fix: Terapkan pemeriksaan keanggotaan `needs` pada semua item di detail dan Open PO. Kembalikan 404 jika `needs.has(item.id)` bernilai false.

Coverage: AGENTS.md; backend dan frontend rules serta checklist code/security review; testing policy; diff slice 4; README BR1–BR21 dan AC; `flow.md`, `data.md`, `api.md`, `ui.md`; plan; review BE/FE r1–r2; bukti security backend dan frontend; file implementasi terkait `rm-forecast.read.shared.ts`, `rm-planning.scope.shared.ts`, `rm-planning.item-scope.shared.ts`, `rm-forecast.mapper.utils.ts`, `rm-forecast.mutation.shared.ts`, dan shared `rm-forecast.schema.ts`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Pemeriksaan kode difokuskan pada slice 4 dan seam kontrak baca; tidak memeriksa seluruh file target atau file terhapus.

### Disposition

- Slice 4 F1 (medium): accepted. The list keeps only items with a need source (`rm-planning.scope.shared.ts:64`, BR1), but the detail refuses only an Others item without a need (`rm-forecast.read.shared.ts:254`) and the Open PO read checks nothing (`:271`). `api.md:34-35` promises 404 for an item that is not planned. `QueryForecastRmOpenPoSchema` carries `month` and `year` (`rm-forecast.schema.ts:198-200`), so the Open PO read can apply the same check. Fix: be-br1.
- Slice 4 F1, amended after the check of be-br1 `e2740c7ca`: the detail half stays accepted (the web never calls the detail; the endpoint takes `horizon` and `temporary_view` as the list does). The Open PO half is rejected with evidence: the Open PO page is empty for every item until S4 (BR9, `rm-forecast.read.shared.ts:262`), and `QueryForecastRmOpenPoSchema` has no `temporary_view` or `horizon` (`open-po-dialog.tsx:16`), so a need check gives a false 404 on `/forecast/rm-tmp`. Follow-up be-br1b restores the Open PO read.

## Slice 5

Verdict: APPROVED  
Summary: Tidak ada temuan high atau medium yang terbuka pada slice ini. Perbaikan cleanup untuk SKU tetap sesuai dengan disposisi review sebelumnya.

Findings:
- Tidak ada temuan.

Coverage: Diff lengkap `slice5.diff`; sembilan file dalam `slice5.files`; README, flow, data, API, dan UI docs; bagian notes dan ledger plan; aturan serta checklist review backend/frontend; testing policy; bukti security backend dan frontend; disposisi review BE dan FE r1–r2.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak membuka berkas yang tercantum di `deleted.txt` atau meninjau kode produksi di luar slice ini.

## Slice 6

Verdict: REVISE  
Summary: **[Certain]** Pembacaan daftar memuat dan mengurutkan semua item yang memenuhi syarat sebelum mengambil halaman. Tidak ada batas server untuk jumlah baris atau biaya pemrosesan.

Findings:
- id: F1
  severity: medium
  rule: S22, D10
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.item-scope.shared.ts:53
  evidence: `fetchPlannedItems` menjalankan `findMany` tanpa `take`. `fetchItemPlanningScope` baru menerapkan `skip` dan `take` setelah membaca, memfilter, dan mengurutkan seluruh hasil di memori. Batas laporan 50.000 baris diperiksa setelah pembacaan ini. Jumlah item yang memenuhi syarat tidak dibatasi, sehingga satu permintaan daftar atau laporan dapat memicu pembacaan dan pemrosesan tanpa batas.
  fix: Batasi jumlah kandidat di server dan tolak permintaan yang melampaui batas sebelum memuat seluruh scope. Terapkan pembatasan yang sama pada alur laporan.

Coverage: `AGENTS.md` (baris 1–150); katalog aturan backend; checklist backend-code-review, backend-security-review, frontend-dev-flow, dan frontend-code-review; testing policy; `rm-planning.item-scope.shared.ts`, `rm-planning.scope.shared.ts`, `rm-planning.read.shared.ts`, `rm-planning.mutation.shared.ts`, `recipe-bom.item.shared.ts`; README modul, `ui.md`, `flow.md`, plan; security evidence backend; disposisi review BE r1/r2 dan FE r1/r2; bagian awal diff slice 6.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak membaca seluruh diff slice 6, seluruh file target, semua tes, atau security evidence FE; karena itu saya tidak dapat menyatakan cakupan seluruh branch telah diperiksa.

### Disposition

- Slice 6 F1 (medium): rejected with evidence. The query is bounded by `needItemIds` (`rm-planning.item-scope.shared.ts:58`): only items with a need source in the period, so the size follows the item master, not the request (S22 is about request-controlled size). The supplier group (BR10) and the sort by computed need apply after the read, so an SQL page is not possible without a redesign; the old RM reader also sorted in memory (`origin/staging` `rm-planning.scope.shared.ts:392`, `sorted.slice`). The report keeps `REPORT_MAX_ROWS` 50 000 (`rm-planning.report.shared.ts:11`).

## Slice 7

Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan temuan high atau medium yang masih terbuka pada slice 7. Kontrak catatan dan riwayat model memakai `item_id` secara konsisten antara shared, backend, dan frontend.

Findings:
- Tidak ada.

Coverage: Diff lengkap `slice7.diff`; `rm-write-eligibility.shared.ts`, `note.service.ts`, `note.route.ts`, `model-history.service.ts`, `rm-note.read.shared.ts`; skema shared catatan dan Forecast RM; layanan frontend catatan dan Forecast RM; bagian relevan README, flow, API, data, UI, dan plan; review kode BE/FE ronde 1 dan 2; bukti security BE/FE; aturan backend/frontend yang terbaca dan testing policy.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak membuka file terhapus yang dikecualikan. Keluaran pembacaan beberapa dokumen dan katalog aturan terpotong; bagian terkait slice ini saya periksa lewat pencarian terarah.

## Slice 8

Verdict: REVISE  
Summary: **[Certain]** Endpoint approve/koreksi item Work Order sudah ada di API dan UI, tetapi tidak tercantum dalam spesifikasi elemen layar atau matriks permission. Kolom laporan `recommendation_base` juga masih diterima kontrak, padahal hasilnya kosong.

Findings:
- id: F1
  severity: low
  rule: FU10
  path: docs/modules/forecast/rm-items/ui.md:77
  evidence: Elemen Work Order hanya mendokumentasikan simpan dan reset dengan permission `forecast:rm:workorder-write`. API mendokumentasikan endpoint approve dan koreksi serta permission Purchase kandidat di [api.md](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s3b-rm-recommendation/docs/modules/forecast/rm-items/api.md:40), dan UI menggunakannya. Matriks permission juga tidak mencatat aksi tersebut.
  fix: Dokumentasikan aksi approve dan koreksi beserta permission bucket Purchase yang berlaku di elemen layar dan matriks permission.
- id: F2
  severity: medium
  rule: H01
  path: packages/shared/src/forecast/rm/rm-planning.schema.ts:27
  evidence: Skema masih menerima `recommendation_base`, tetapi backend selalu mengembalikan `null` untuk kolom itu di [rm-forecast.service.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s3b-rm-recommendation/apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:680). Akibatnya permintaan laporan yang valid dapat menghasilkan kolom kosong tanpa memberi tahu pemanggil bahwa kolom lama sudah tidak berlaku.
  fix: Hapus kolom dari skema dan pemetaan laporan beserta uji terkait, atau kembalikan nilai yang valid jika kolom masih didukung.

Coverage: `AGENTS.md` (150 baris pertama); katalog aturan backend dan frontend; checklist backend/frontend code review dan security review; kebijakan tes; seluruh diff `slice8.diff`; `README.md`, `api.md`, `flow.md`, `data.md`, `ui.md`; bagian rencana, ledger, dan notes; review BE/FE r1–r2; bukti security BE; `rm-forecast.service.ts`, `rm-work-order.shared.ts`, `recommendation-work-order-panel.tsx`, `planning-report.ts`, `rm-planning.schema.ts`.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak membuka file dalam `deleted.txt` dan tidak membaca seluruh file tes atau seluruh isi plan.

### Disposition

- Slice 8 F1 (low): accepted. `ui.md` → Work Order elements name only save and reset; add approve and correction with the Purchase bucket keys (api.md:40-41). Fix: orchestrator (doc author).
- Slice 8 F2 (medium): accepted, same as slice 24 F1. `ui.md:16` removes the "Rekomendasi Base" column (BR12), but `RmPlanningColumnSchema` still accepts `recommendation_base` (`rm-planning.schema.ts:27`) and the backend returns an empty value (`rm-forecast.service.ts:680`, `rm-planning.report.shared.ts:95`). No screen sends it (`master-columns.ts:3` excludes it), so the removal breaks no client. Fix: be-br1 (contract, API, and the two web references).

## Slice 9

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice 9. Filter mempertahankan pembacaan legacy Prodev dan Purchase pada Work Order RM lama; laporan resep memakai helper konversi bersama.

Findings:
- Tidak ada.

Coverage: Diff slice 9 dan file terkini `work-order.service.ts`, `recipe-report.shared.ts`, `purchase-order.shared.ts`; tes Prodev Work Order, Purchase item Work Order, dan laporan resep; bagian relevan README, `flow.md`, `data.md`, `api.md`, `ui.md`, plan, serta bukti security review.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Status PASS dan hasil tes pada bukti security diperiksa dari catatan, tidak diverifikasi ulang.

## Slice 10

Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan temuan high atau medium yang terbuka pada slice 10. Filter `item_id IS NULL` menjaga jalur kandidat Purchase pada Work Order RM lama, sementara Work Order item tidak lolos daftar atau persetujuan massal.

Findings:
- Tidak ada.

Coverage: `AGENTS.md` (150 baris pertama); diff slice 10; `candidates.open-work-orders.shared.ts`, `candidates.units.shared.ts`, dan bagian relevan `candidates.service.ts`; bagian README, `flow.md`, `api.md`, dan plan yang memuat BR15, BR21, AC20, T7, dan N4; disposisi review backend dan frontend r1/r2; bukti security backend; backend/frontend rule index, checklist review, dan testing policy.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak membuka file terhapus yang dikecualikan.

## Slice 11

Verdict: REVISE  
Summary: **[Certain]** Diff slice 11 hanya mengubah tes dan fixture, tetapi menghapus cakupan regresi penting untuk perilaku RM_ENGINE yang tetap ada dan mengubah cleanup sehingga menghapus semua buffer. Saya juga menemukan tes reset yang masih hanya memakai baris RM lama, tanpa memverifikasi bahwa operasi period hanya menyentuh baris item.

Findings:
- id: F1
  severity: medium
  rule: T01/T07
  path: apps/api/src/test/forecast/rm/buffer/buffer.apply.test.ts:8
  evidence: Perubahan menghapus pengujian buffer RM_ENGINE untuk list dan detail, termasuk perubahan nilai forecast, buffer pada FINALIZED/DRAFT, override, kebutuhan produksi, batas numerik, dan pagination. Komentar menyebut tes itu kembali di S3b-2, tetapi RM_ENGINE tetap tersedia bagi baris lama selama S3b-1; cakupan lama diperlukan untuk memastikan perilaku legacy tidak berubah.
  fix: Pertahankan tes RM_ENGINE dengan fixture RM lama untuk memastikan perilakunya tidak berubah, dan tambahkan tes terpisah untuk filter item.
- id: F2
  severity: medium
  rule: T01/T02
  path: apps/api/src/test/forecast/rm/rm-reset-work-order-eligibility.test.ts:67
  evidence: Tes “deleteForecastRmByPeriod” hanya memeriksa operasi pada data item, padahal fungsi masih memproses baris RM lama. Tes tidak menyisipkan baris RM lama pada periode yang sama, sehingga tidak membuktikan operasi item hanya mengubah baris `item_id` atau mempertahankan baris `rm_id`.
  fix: Tambahkan baris RM lama dan baris item pada periode sama; pastikan hanya baris item berubah.
- id: F3
  severity: medium
  rule: T04
  path: apps/api/src/test/forecast/rm/buffer/buffer.apply.test.ts:16
  evidence: `beforeEach` menghapus seluruh `rmForecastBuffer`, dan `afterEach` mengulang penghapusan. Ini menghapus data buffer yang mungkin dibuat tes lain dalam worker yang sama, melanggar isolasi fixture dan dapat membuat hasil suite bergantung pada urutan.
  fix: Beri buffer tes ini nama/prefix unik dan hapus hanya baris yang dibuat fixture tersebut.
- id: F4
  severity: low
  rule: T01/T02
  path: apps/api/src/test/forecast/rm/rm-reset-work-order-eligibility.test.ts:72
  evidence: Tes `deleteForecastRmByPeriod` tidak memeriksa jumlah maupun isi Work Order Changes. Karena baris itu terpisah dari forecast dan safety stock, tes saat ini tidak menangkap regresi jika period delete mengubah riwayat perubahan Work Order.
  fix: Seed satu baris perubahan untuk item dan satu untuk RM lama, lalu tegaskan keduanya tidak berubah.

Coverage: AGENTS.md (150 baris awal); katalog backend/frontend dan checklist code/security review; kebijakan tes; review backend/frontend r1–r2; security evidence BE/FE; diff lengkap `slice11.diff`; file terkini `rm-item-readers.arch.test.ts`, tes buffer apply/finalize/sort, `item-planning.fixture.ts`, `prodev-supply.test.ts`, `rm-category-filter.test.ts`, `rm-issuance-order.test.ts`, `rm-model-history.routes.test.ts`, `rm-reset-work-order-eligibility.test.ts`, `forecast-setting.snapshot.ts`; konteks `README.md`, `flow.md`, `data.md`, `api.md`, dan bagian terkait plan.  
Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak membuka file dalam `deleted.txt`. Saya tidak meninjau ulang semua berkas produksi atau seluruh 27 slice; review ini terbatas pada slice 11 dan konteks yang dibaca.

### Disposition

- Slice 11 F1 (medium): rejected with evidence. Plan N6 and ledger decision T11 (`docs/plans/2026-12-09-item-s3b1-rm-recommendation.md:91`, `:171`): RM_ENGINE stops between S3b-1 and S3b-2; the run answers 409 `RM_ENGINE_NOT_ON_ITEMS`, and BR3 keeps old RM rows out of every read. No legacy RM_ENGINE behavior is reachable in S3b-1; S3b-2 restores the listed tests on items.
- Slice 11 F2 (medium): accepted. `deleteForecastRmByPeriod` filters `item_id: { not: null }` (`rm-forecast.reset.shared.ts:198`), but no test proves that an old RM row of the same period stays (BR3). Fix: be-br1.
- Slice 11 F3 (medium): rejected with evidence. The same `rmForecastBuffer.deleteMany({})` is on `origin/staging` (`buffer.apply.test.ts:49`, `:215`); `setup.ts:149` resets the table for each worker database (ADR 0011), and the files of one worker run one after the other. The buffer has no prefix key to scope by.
- Slice 11 F4 (low): accepted. Add one item and one old RM Work Order Change row and assert both stay. Fix: be-br1.

## Slice 12

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium pada slice 12. Perubahan tes memindahkan cakupan sign-off ke Work Order item dan mempertahankan cakupan legacy untuk Prodev, Discontinue, dan Purchase.

Findings:
- Tidak ada.

Coverage: `slice12.diff` dan `slice12.files`; `AGENTS.md`; katalog aturan backend dan frontend; checklist backend/frontend code review dan security review; `docs/conventions/testing-policy.md`; dokumen modul `README.md`, `flow.md`, `data.md`, `api.md`, `ui.md`; plan; bukti security backend; disposisi review BE r1/r2 dan FE r1/r2; tes route approve item Work Order serta filter layanan Purchase terkait.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. File terhapus tidak dibuka.

## Slice 13

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice 13. Tes migrasi memeriksa pelestarian baris lama, batasan owner dan item, indeks unik, serta aturan hapus; tes hapus item dan reset sesuai relasi Restrict/Cascade yang didokumentasikan.

Findings:
- Tidak ada.

Coverage: Diff slice 13; tes migrasi `rm-planning-item-key`, tes `item-trash-planning-history`, setup tes dan reset, serta perubahan tes forecast, laporan, activity log, middleware, dan migrasi Discontinue yang tercantum dalam diff. Saya juga memeriksa `README.md`, `flow.md`, `data.md`, `api.md`, bagian awal plan, kebijakan tes, katalog aturan backend dan frontend, checklist code review, serta bukti security backend dan frontend.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak membuka berkas terhapus yang dikecualikan dan tidak meninjau ulang implementasi di luar slice ini.

## Slice 14

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice 14. Saya menemukan satu ketidakakuratan label berseverity low: dialog memilih item, tetapi beberapa teks masih menyebut RM.

Findings:
- id: F1
  severity: low
  rule: FU08
  path: apps/web/src/features/forecast/rm/components/bulk-material-dialog.tsx:24
  evidence: Dialog dapat menampilkan item FG dan RM, tetapi teksnya menyebut “Hide RM” dan menjelaskan pilihan sebagai material. Baris 20 di file yang sama juga menghitung hasil dengan `item_id` dan mencari berdasarkan SKU atau nama.
  fix: Ganti label dan keterangan cakupan dengan istilah yang sesuai untuk semua item, seperti “Sembunyikan item” dan “item dipilih”.

Coverage: `AGENTS.md`; katalog aturan backend dan frontend; checklist backend-code-review, backend-security-review, frontend-code-review, dan frontend-security-review; `docs/conventions/testing-policy.md`; `README.md` dan bagian terkait `ui.md` modul RM items; disposisi review BE r1/r2 dan FE r1/r2; seluruh `/tmp/item-s3b-rm-recommendation/branch-review/slice14.diff`; file saat ini `material-columns.tsx` dan `bulk-material-dialog.tsx`.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Review dibatasi pada slice 14; saya tidak memeriksa seluruh branch atau berkas yang ditandai untuk tidak dibuka.

### Disposition

- Slice 14 F1 (low): accepted. The dialog covers FG and RM items; use item wording ("Sembunyikan item", "item dipilih"). Fix: fe-br1.

## Slice 15

Verdict: REVISE  
Summary: [Certain] Cetak rekomendasi pada layar `/forecast/rm-tmp` menghapus kolom SKU. Dokumen UI menetapkan `sku` dan `name` sebagai identitas laporan, dan helper untuk layar utama sudah mempertahankan keduanya.

Findings:
- id: F1
  severity: medium
  rule: FD02
  path: apps/web/src/features/forecast/rm/components/forecast-rm-tmp-list.tsx:192
  evidence: Filter `recommendationPrintColumns` membuang `"sku"` dari kolom cetak grup. `docs/modules/forecast/rm-items/ui.md` mensyaratkan laporan CSV/cetak memuat `sku` dan `name`; layar utama memakai helper yang mempertahankan kedua kolom.
  fix: Gunakan helper `recommendationPrintColumns` yang sama seperti layar utama, lalu pastikan cetak grup pada `/forecast/rm-tmp` menyertakan SKU dan nama.

Coverage: AGENTS.md (bagian yang dibaca); diff lengkap `slice15.diff`; sepuluh file pada `slice15.files`; `ui.md`; testing policy; frontend rules dan checklist code review; bukti frontend security; review BE r1/r2 dan FE r1/r2 untuk disposisi temuan sebelumnya; helper `recommendation-state.ts`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak membaca semua berkas target modul dan plan secara penuh, seluruh checklist keamanan backend, atau berkas yang tercantum sebagai terhapus.

### Disposition

- Slice 15 F1 (medium): accepted. `forecast-rm-tmp-list.tsx:192` copies the print rule and drops `sku`; the shared helper `recommendationPrintColumns` (`recommendation-state.ts:65`) keeps `sku` and `name` (ui.md, BR19). Fix: fe-br1 (reuse the helper).

## Slice 16

Verdict: APPROVED  
Summary: [Likely] Saya tidak menemukan temuan high atau medium pada diff slice 16. Perubahan UI memakai identitas item dan endpoint Work Order item; rumus serta tampilan stok sesuai BR8 dan BR12.

Findings:
- Tidak ada.

Coverage: `AGENTS.md` (baris 1–150); katalog aturan backend dan frontend; `docs/conventions/testing-policy.md`; `docs/modules/forecast/rm-items/README.md` (baris 1–150); `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (baris 270–310); `apps/web/src/features/forecast/rm/rm.queries.ts` (baris 65–90); `recommendation-work-order-panel.tsx` (baris 1–150); serta seluruh diff yang diberikan sampai baris 950-an, termasuk komponen dan tes UI yang berubah.

Limitations: Tidak membaca semua checklist backend dan security, seluruh dokumen modul dan plan, review terdahulu r2, atau bukti security. Saya tidak memeriksa setiap file di luar diff yang diberikan. Tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Slice 17

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium yang terbuka pada slice ini. Ada dua ketidakcocokan UI berseverity low dengan cakupan item dan rancangan identitas.

Findings:
- id: F1
  severity: low
  rule: FU10
  path: apps/web/src/features/forecast/rm/components/safety-ratio-dialog.tsx:60
  evidence: Judul hanya menampilkan `row.name`, padahal `ui.md` menetapkan dialog menyebut item dengan SKU dan nama. Item bernama sama jadi sulit dibedakan.
  fix: Tampilkan `row.sku` bersama `row.name` pada judul dialog.

- id: F2
  severity: low
  rule: FU08
  path: apps/web/src/features/forecast/rm/components/run-dialog.tsx:102
  evidence: Aksi global menyebut “semua RM eligible”, sedangkan cakupan perencanaan mencakup RM dan FG dengan `plan_purchase` (BR1).
  fix: Ubah keterangan global agar menyebut semua item eligible.

Coverage: AGENTS.md (baris 1–150); indeks aturan backend dan frontend; checklist frontend code review dan security review; testing policy; diff slice17; komponen `run-dialog`, `safety-ratio-dialog`, `work-order-dialog`, `total-need-dialog`, dan `reset-confirm-dialog`; tes komponen yang berubah; kontrak `rm-forecast.schema.ts`; bagian relevan README, `ui.md`, dan plan; disposisi review frontend r1/r2 dan backend r2.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak memeriksa semua file dan seluruh isi dokumen target; fokus pada slice17, kontrak yang dipakai, dokumen terkait, dan disposisi sebelumnya.

### Disposition

- Slice 17 F1 (low): accepted. Show SKU with the name in the safety-ratio dialog title. Fix: fe-br1.
- Slice 17 F2 (low): accepted. "semua RM eligible" → item wording (BR1). Fix: fe-br1.

## Slice 18

Verdict: APPROVED  
Summary: [Certain] Pada slice 18, identitas RM pada dialog riwayat Work Order dan catatan beralih ke `item_id`, SKU, dan nama item sesuai kontrak. Tidak ditemukan temuan high atau medium yang terbuka.

Findings:
- Tidak ada.

Coverage: [Certain] Diff `slice18.diff`; seluruh file sumber komponen yang berubah; tes dialog Work Order dan catatan yang berubah; `AGENTS.md`; aturan dan checklist review frontend/backend; `docs/conventions/testing-policy.md`; bagian relevan `README.md`, `ui.md`, `api.md`, dan plan; disposisi review FE r1–r2 dan BE r1–r2; bukti security FE berstatus PASS.

Limitations: [Certain] Review ini terbatas pada slice 18 dan konteks yang disebutkan, bukan seluruh 27 slice. Saya tidak menjalankan tes atau gate sesuai instruksi.

## Slice 19

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium pada slice ini. Perubahan laporan dan identitas item sesuai kontrak; temuan sebelumnya tentang kolom nama/SKU dan UUID sudah ditangani.

Findings:
- Tidak ada.

Coverage: Diff `slice19.diff`; `planning-report.ts`; layanan, query, dan hook catatan; tes layanan catatan, laporan, dan pemilihan baris; aturan frontend; kebijakan tes; review FE sebelumnya; README modul untuk konteks BR/AC.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa Git. Perintah awal `bun run team:whoami` gagal karena skrip mencoba mengakses Git; saya tidak mengulanginya. Tidak meninjau backend atau kontrak bersama karena tidak muncul pada diff slice ini.

## Slice 20

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan terbuka pada diff slice 20 yang saya periksa. Transport web memakai `item_id` dan skema Work Order Purchase yang sesuai keputusan di `api.md`; tes memeriksa pemetaan request terkait.

Findings:
- Tidak ada.

Coverage: `AGENTS.md` (baris 1–150); katalog aturan backend dan frontend; checklist backend-code-review, backend-security-review, dan frontend-code-review; `docs/conventions/testing-policy.md`; review BE/FE r1–r2 dan bukti keamanan berstatus PASS; `README.md`, `flow.md`, `data.md`, `api.md`, `ui.md`, dan plan; seluruh `slice20.diff` serta sembilan file pada `slice20.files`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak membuka file yang tercantum di `deleted.txt`. Review kode ini terbatas pada slice 20; slice branch lainnya tidak diperiksa ulang.

## Slice 21

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium pada slice ini. Ada satu celah uji low: tes mutasi perencanaan memakai ID yang bukan UUID, sehingga tidak membuktikan pemetaan sesuai kontrak item.

Findings:
- id: F1
  severity: low
  rule: FQ07
  path: apps/web/src/test/forecast/rm/use.planning.test.tsx:30
  evidence: Tes memakai `"a"` sebagai `item_id` dan `item_ids` (baris 30, 40, 49, 60–61). Nilai itu bukan UUID sesuai `ItemIdSchema`; tes hanya membuktikan nilai tersebut diteruskan ke service.
  fix: Gunakan UUID valid pada input, lalu pastikan UUID yang sama diteruskan ke service.

Coverage: `AGENTS.md` (baris 1–150); aturan backend dan frontend serta checklist backend code/security review; `docs/conventions/testing-policy.md`; README, `flow.md`, `data.md`, `api.md`, dan `ui.md` modul; plan dan ledger; diff `slice21.diff`; implementasi `use.planning-report.ts`, `use.planning.ts`, `use.recommendation-bulk.ts`; tes laporan, mutasi perencanaan, dan bulk approval; skema shared RM; bukti frontend security review dan disposisi ronde sebelumnya.

Limitations: Tidak membuka berkas terhapus sesuai instruksi. Tidak menjalankan tes atau gate. Revisinya terbatas pada diff slice ini dan konteks yang dibaca; saya tidak meninjau ulang seluruh implementasi backend atau frontend di luar slice.

### Disposition

- Slice 21 F1 (low): accepted. Use valid UUIDs for `item_id` and `item_ids` in `use.planning.test.tsx`. Fix: fe-br1.

## Slice 22

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium yang terbuka pada slice 22. Tes baru memeriksa catatan Discontinue sebagai teks baca-saja dan tanda pisah saat catatan kosong, sesuai BR21 dan AC26b.

Findings:
- Tidak ada.

Coverage: Diff `slice22.diff`; `material-tab.tsx`, `material-columns.tsx`, `material-note-text.tsx`; tes catatan Discontinue, tes identitas item, dan perubahan tes Forecast Settings; bagian relevan README BR21/AC26b dan `ui.md`; disposisi serta bukti security review FE/BE; katalog aturan backend/frontend dan testing policy.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa seluruh `flow.md`, `data.md`, `api.md`, atau plan; peninjauan dokumen dibatasi pada bagian yang relevan dengan slice ini. `team:whoami` gagal karena `origin/staging` tidak terjangkau.

## Slice 23

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan pada diff slice 23. Perubahan yang diperiksa memperbarui fixture dan ekspektasi tes agar memakai kontrak item, termasuk `sku` dan `name` pada laporan.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`; aturan backend dan frontend; checklist backend/frontend code review dan security review; testing policy; `README.md`, `flow.md`, `data.md`, `api.md`, `ui.md`; plan beserta bagian ledger yang terbaca; diff lengkap `slice23.diff` dan daftar sembilan file slice 23; disposisi review BE/FE r1–r2; bukti security BE/FE berstatus PASS.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak membuka file terhapus atau meninjau ulang implementasi produksi di luar diff slice 23.

### Disposition

- Slice 23: the first run answered BLOCKED with an incomplete read (no finding; saved as `out23-try1.txt`). The procedure retries once; the retry is the reply above (APPROVED).

## Slice 24

Verdict: REVISE  
Summary: [Certain] Kontrak export masih menerima kolom `recommendation_base`, tetapi backend selalu mengembalikan nilai kosong setelah fitur anchor dihapus. Catatan ledger juga salah menyebut jumlah CHECK dalam migrasi.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: packages/shared/src/forecast/rm/rm-planning.schema.ts:27
  evidence: `recommendation_base` masih menjadi kolom export yang valid. Setelah aturan BR12 menghapus pembulatan anchor, backend selalu mengembalikan string kosong untuk kolom itu di `rm-planning.report.shared.ts:94-95`; UI juga menyatakan kolom tersebut dihapus dari tab Kertas Tester (`ui.md:14`). Konsumen yang meminta kolom ini mendapat kolom kosong tanpa penolakan validasi.
  fix: Hapus `recommendation_base` dari skema shared, pemetaan laporan backend dan frontend, serta assertion tes yang masih mengizinkannya.
- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-12-09-item-s3b1-rm-recommendation.md:148
  evidence: Ledger menyatakan migrasi memiliki 12 CHECK. Migrasi sebenarnya menetapkan 23 CHECK: dua pada masing-masing dari 11 tabel, ditambah satu CHECK sumber pada `rm_work_orders` (`migration.sql:151-194`).
  fix: Perbarui jumlah CHECK di ledger menjadi 23.

Coverage: AGENTS.md yang diberikan; indeks aturan backend dan frontend; checklist backend/frontend code review dan security review; testing policy; diff slice24; `schema.prisma`; migrasi; skema dan tes shared RM planning/work order; `README.md`, `flow.md`, `data.md`, `api.md`, `ui.md`; plan dan bagian ledger; disposisi review BE/FE sebelumnya; bukti security BE/FE berstatus PASS.

Limitations: Saya tidak membaca ulang seluruh kode runtime branch; untuk slice lain saya memakai disposisi review sebelumnya. Saya tidak menjalankan Git, tes, atau gate sesuai instruksi.

### Disposition

- Slice 24 F1 (medium): accepted, see slice 8 F2.
- Slice 24 F2 (low): accepted. The migration has 23 CHECK constraints; the T4 phase B ledger row says 12. Fix: orchestrator (ledger).

## Slice 25

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan pada diff slice 25 atau kontrak dan dokumen yang diperiksa. Saya tidak menjalankan tes atau gate, sesuai instruksi.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`; katalog aturan backend dan frontend; checklist backend-code-review, backend-security-review, frontend-code-review, dan frontend-security-review; `docs/conventions/testing-policy.md`; README, `flow.md`, `data.md`, `api.md`, dan `ui.md` untuk `forecast/rm-items`; plan S3b-1, termasuk notes dan ledger; bukti security BE dan FE; seluruh `slice25.diff` dan kedelapan file yang tercantum di dalamnya.

Limitations: Tidak menjalankan tes, gate, atau Git sesuai instruksi. Tidak membuka file yang tercantum di `deleted.txt`, sesuai instruksi.

## Slice 26

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka pada slice 26. Tes yang ditinjau memastikan Work Order item tidak memengaruhi pembacaan legacy, sementara Work Order RM lama tetap diproses.

Findings:
- Tidak ada.

Coverage: `slice26.diff` dan tujuh berkas di `slice26.files`; `apps/api/src/test/fixtures/race.ts`; `AGENTS.md`; aturan dan checklist review backend/frontend; kebijakan pengujian; dokumen modul `README.md`, `flow.md`, `data.md`, `api.md`, `ui.md`; plan dan catatan review ronde sebelumnya; bukti security backend dan frontend.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau. Saya tidak membuka berkas yang tercantum di `deleted.txt`.

## Slice 27

Verdict: REVISE  
Summary: **[Certain]** Saya menemukan contoh Postman yang tidak cocok dengan skema request dan dua pelanggaran aturan formulir frontend. Bukti security berstatus PASS; saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: H02, H01
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:21589
  evidence: Contoh approve mengirim `{"version": 1}`, tetapi skema bersama mewajibkan `work_order_id`, `expected_version`, `month`, dan `year`. Contoh simpan dan hapus koreksi juga memakai `version`, bukan `expected_version` pada baris 21631 dan 21673. Endpoint memakai validasi JSON ketat, sehingga contoh tersebut ditolak.
  fix: Perbarui ketiga body agar memakai field wajib sesuai skema bersama dan endpoint masing-masing.

- id: F2
  severity: medium
  rule: FF01, FF02, FF05, FF06
  path: apps/web/src/features/forecast/rm/components/recommendation-work-order-panel.tsx:47
  evidence: Form koreksi menyimpan field dengan `useState` dan memeriksa kuantitas hanya dengan `Number.isFinite` serta nilai nonnegatif. Nilai seperti `1.234` lolos pemeriksaan di baris 61, tetapi ditolak oleh `Decimal18x2Schema`; error kemudian hanya menjadi toast tanpa pemetaan ke field.
  fix: Gunakan `react-hook-form`, `zodResolver`, skema turunan dari request bersama, dan `handleApiFormError` untuk menampilkan validasi pada field.

- id: F3
  severity: medium
  rule: FF08
  path: apps/web/src/features/forecast/rm/components/recommendation-work-order-panel.tsx:158
  evidence: Hapus koreksi adalah tindakan destruktif, tetapi konfirmasinya memakai `Dialog` buatan sendiri. Aturan FF08 mewajibkan `ConfirmDialog` dengan `variant="destructive"`.
  fix: Ganti dialog konfirmasi hapus dengan `ConfirmDialog` dan teruskan penghapusan melalui action hook yang ada.

- id: F4
  severity: low
  rule: FD08
  path: apps/web/src/features/forecast/rm/components/recommendation-work-order-panel.tsx:30
  evidence: `formatQty` memakai `toLocaleString()` langsung, padahal FD08 mewajibkan helper format angka dan kuantitas dari `@/lib/utils`.
  fix: Gunakan helper kuantitas yang sudah tersedia.

Coverage: AGENTS.md (bagian awal); katalog aturan backend dan frontend serta checklist code review dan security review; testing policy; README modul (BR/AC); bagian endpoint Work Order di `api.md`; plan (bagian awal); bukti keamanan BE dan FE; laporan review BE/FE ronde 1 dan 2 beserta disposisinya; diff slice 27; panel Work Order, dialog pemanggil, route backend, skema bersama, dan contoh Postman terkait.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Review kode branch sebelumnya mengacu pada laporan ronde 1 dan 2; saya tidak membaca ulang semua berkas setiap slice secara penuh.

### Disposition

- Slice 27 F1 (medium): accepted. The approve body sends `version` only; `RequestPurchaseRmCandidateApproveSchema` is strict and needs `work_order_id`, `expected_version`, `month`, `year` (`candidates.schema.ts:67-70`); the correction save and delete bodies need `expected_version` (`:113-123`). Fix: orchestrator (Postman author of T24).
- Slice 27 F2 (medium): accepted. FF01, FF02, FF06: the correction form uses `useState` and a local number check (`recommendation-work-order-panel.tsx:47-61`); `1.234` passes it but `Decimal18x2Schema` refuses it, and the error becomes a toast only. Fix: fe-br1.
- Slice 27 F3 (medium): accepted. FF08: the delete confirmation is a hand-made `Dialog` (`:158`); use `ConfirmDialog` with `variant="destructive"`. Fix: fe-br1.
- Slice 27 F4 (low): accepted. FD08: `formatQty` uses `toLocaleString` (`:30`); use the quantity helper of `@/lib/utils`. Fix: fe-br1.
